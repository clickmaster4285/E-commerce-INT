const bcrypt = require("bcryptjs");
const { OWNER_ROLE, ADMIN_ROLES, STAFF_ROLES, ASSIGNABLE_ROLES, isOwnerRole, isAdminRole, isStaffRole } = require("../utils/roles");
const User = require("../models/User");
const Employee = require("../models/Employee");
const { validatePhone } = require("../utils/phoneValidator");
const log = require("../utils/logger");
const { escapeRegex } = require("../utils/escapeRegex");
const { persistAvatar } = require("../utils/avatarFiles");
const { parsePagination, paginationMeta } = require("../utils/paginate");
const { nextSeq, formatNumber, maxNumericSuffix } = require("../utils/counter");

const employeeCodeSeed = () => maxNumericSuffix(Employee, "employeeCode", /^EMP-\d+$/);
const nextEmployeeCode = async () =>
  formatNumber("EMP-", await nextSeq("employee", { seed: employeeCodeSeed }), 5);

// =====================================================
// ACTIVITY HELPER
// =====================================================

const pushActivity = async (employeeDocId, activityData) => {
  try {
    if (!employeeDocId) return;

    await Employee.findByIdAndUpdate(employeeDocId, {
      $push: {
        activities: {
          $each: [
            {
              ...activityData,
              timestamp: new Date(),
            },
          ],
          $position: 0,
          $slice: 100,
        },
      },
    });
  } catch (err) {
    log.error("⚠️ pushActivity error:", err.message);
  }
};

// =====================================================
// ACTIVITY PERFORMER HEALING (legacy rows)
// =====================================================
// Purani activity rows me performer ka naam placeholder ke tor par save ho
// gaya tha (jaise "Employee account created by User"), is liye timeline par
// asli admin/employee ke bajaye "User" dikhta tha. Aise rows ko read karte
// waqt performedBy (Employee / User id) se asli naam resolve kar ke dikhate
// hain — koi DB migration chahiye hi nahi.

const PLACEHOLDER_PERFORMER_NAMES = new Set([
  "user",
  "admin",
  "system",
  "unknown",
  "n/a",
]);

const isObjectIdLike = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));

const isPlaceholderPerformer = (name) =>
  !name || PLACEHOLDER_PERFORMER_NAMES.has(String(name).trim().toLowerCase());

const healActivityPerformers = async (activities) => {
  if (!Array.isArray(activities) || activities.length === 0) {
    return Array.isArray(activities) ? activities : [];
  }

  const idsToResolve = [
    ...new Set(
      activities
        .filter(
          (activity) =>
            isObjectIdLike(activity?.performedBy) &&
            isPlaceholderPerformer(activity?.performedByName)
        )
        .map((activity) => String(activity.performedBy))
    ),
  ];

  if (idsToResolve.length === 0) return activities;

  // createdby/performedBy kabhi Employee ho sakta hai, kabhi User
  const [employees, users] = await Promise.all([
    Employee.find({ _id: { $in: idsToResolve } }).select("name email").lean(),
    User.find({ _id: { $in: idsToResolve } }).select("name email").lean(),
  ]);

  const nameById = new Map();
  for (const person of [...employees, ...users]) {
    const realName = person?.name || person?.email;
    if (realName) nameById.set(String(person._id), realName);
  }

  return activities.map((activity) => {
    if (
      !isObjectIdLike(activity?.performedBy) ||
      !isPlaceholderPerformer(activity?.performedByName)
    ) {
      return activity;
    }

    const realName = nameById.get(String(activity.performedBy));
    if (!realName) return activity;

    const placeholder = String(activity.performedByName || "").trim();

    return {
      ...activity,
      performedByName: realName,
      action: placeholder
        ? String(activity.action || "").split(placeholder).join(realName)
        : activity.action,
    };
  });
};

// =====================================================
// PERMISSION HELPER
// =====================================================

const fixPermissions = (oldPerms = {}) => ({
  dashboard: oldPerms?.dashboard ?? true,
  employees: oldPerms?.employees ?? true,
  products: oldPerms?.products ?? true,
  featuredProducts: oldPerms?.featuredProducts ?? oldPerms?.products ?? true,
  reviews: oldPerms?.reviews ?? oldPerms?.products ?? true,
  brands: oldPerms?.brands ?? true,
  categories: oldPerms?.categories ?? true,
  profile: oldPerms?.profile ?? true,
  store: oldPerms?.store ?? true,
  // Store editor — purane records me missing → store permission se fallback
  storeEditor: oldPerms?.storeEditor ?? oldPerms?.store ?? true,
  discounts: oldPerms?.discounts ?? true,
  deals: oldPerms?.deals ?? true,
  bundles: oldPerms?.bundles ?? true,
  banners: oldPerms?.banners ?? true,
  manageStock: oldPerms?.manageStock ?? true,
  shipping: oldPerms?.shipping ?? true,
  orders: oldPerms?.orders ?? oldPerms?.order ?? true,
  order: oldPerms?.order ?? oldPerms?.orders ?? true,
  attribute: oldPerms?.attribute ?? true,
  vendors: oldPerms?.vendors ?? true,
  purchaseOrders: oldPerms?.purchaseOrders ?? true,
  customers: oldPerms?.customers ?? true,
  leads: oldPerms?.leads ?? false,
  quotes: oldPerms?.quotes ?? true,
  invoices: oldPerms?.invoices ?? true,
  finance: oldPerms?.finance ?? false,
  pos: oldPerms?.pos ?? true,
});

const needsPermissionMigration = (perms) => {
  if (!perms || typeof perms !== "object") {
    return true;
  }

  // Old permission keys (dashboard ab dobara valid key hai — is liye old list se hata diya)
  const oldKeys = [
    "users",
    "orders",
    "settings",
  ];

  if (oldKeys.some((key) => perms[key] !== undefined)) {
    return true;
  }

  // New permission keys missing
  const requiredKeys = [
    "dashboard",
    "employees",
    "products",
    "featuredProducts",
    "reviews",
    "brands",
    "categories",
    "profile",
    "store",
    "discounts",
    "deals",
    "bundles",
    "banners",
    "manageStock",
    "shipping",
    "orders",
    "order",
    "attribute",
    "vendors",
    "purchaseOrders",
    "customers",
    "leads",
    "quotes",
    "invoices",
    "finance",
    "pos",
  ];

  return requiredKeys.some(
    (key) => typeof perms[key] !== "boolean"
  );
};

// =====================================================
// GET ALL EMPLOYEES
// =====================================================

// GET /employees/options — lead/assign dropdowns (§9.3)
exports.getEmployeeOptions = async (req, res) => {
  try {
    const { legacyCap } = require("../utils/legacyListCap");
    const search = String(req.query.search || "").trim();
    const limit = legacyCap(req.query.limit, 20);
    const filter = { is_deleted: false, status: "active" };
    if (search) {
      const rx = escapeRegex(search);
      filter.$or = [
        { name: { $regex: rx, $options: "i" } },
        { email: { $regex: rx, $options: "i" } },
      ];
    }
    const employees = await Employee.find(filter)
      .select("_id name role")
      .sort({ name: 1 })
      .limit(limit)
      .lean();
    return res.json({ success: true, data: employees });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAllEmployees = async (req, res) => {
  try {
    const limitRaw = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 0; // 0 = legacy mode
    const search = String(req.query.search || "").trim();
    const statusFilter = String(req.query.status || "all").trim();
    const departmentFilter = String(req.query.department || "all").trim();

    const filter = { is_deleted: false, role: { $nin: ADMIN_ROLES } };
    const conditions = [];
    if (search) {
      const rx = escapeRegex(search);
      conditions.push({
        $or: [
          { name: { $regex: rx, $options: "i" } },
          { email: { $regex: rx, $options: "i" } },
          { phone: { $regex: rx, $options: "i" } },
        ],
      });
    }
    if (statusFilter && statusFilter !== "all") {
      conditions.push({ status: statusFilter });
    }
    if (conditions.length > 1) {
      filter.$and = conditions;
    } else if (conditions.length === 1) {
      Object.assign(filter, conditions[0]);
    }
    if (departmentFilter && departmentFilter !== "all") {
      filter.department = departmentFilter;
    }

    // ---- LEGACY MODE (no limit) -> exact old behavior ----
    if (!limit) {
      const employees = await Employee.find(filter)
        .select("name username email phone status department avatar role")
        .sort({
          created_at: -1,
        })
        .lean();

      // No userId filter — all employees are valid now
      const validEmployees = employees.filter(
        (employee) => employee !== null
      );

      return res.json({
        success: true,
        data: validEmployees,
      });
    }

    // ---- PAGINATED MODE ----
    const { page } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
    const total = await Employee.countDocuments(filter);
    const [activeCount, inactiveCount] = await Promise.all([
      Employee.countDocuments({ is_deleted: false, role: { $nin: ADMIN_ROLES }, status: "active" }),
      Employee.countDocuments({ is_deleted: false, role: { $nin: ADMIN_ROLES }, status: "inactive" }),
    ]);
    const pages = paginationMeta(page, limit, total).pages;
    const safePage = Math.min(page, pages || 1);
    const skipActual = (safePage - 1) * limit;

    const employees = await Employee.find(filter)
      .select("name username email phone status department avatar translations translation_source translation_status")
      .sort({ created_at: -1 })
      .skip(skipActual)
      .limit(limit)
      .lean();

    const validEmployees = employees.filter(
      (employee) => employee !== null
    );
    const locale = String(req.query.locale || "en").toLowerCase();
    const localizedEmployees = validEmployees.map((employee) => {
      const values = employee.translations?.name;
      const translated = values instanceof Map ? values.get(locale) : values?.[locale];
      return { ...employee, translations: { name: translated ? { [locale]: translated } : {} } };
    });

    return res.json({
      success: true,
      data: localizedEmployees,
      pagination: {
        total,
        page: safePage,
        limit,
        pages,
        hasNext: safePage < pages,
        hasPrev: safePage > 1,
      },
      summary: { total: activeCount + inactiveCount, active: activeCount, inactive: inactiveCount },
    });
  } catch (error) {
    log.error(
      "❌ getAllEmployees error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// GET EMPLOYEE BY ID
// =====================================================

exports.getEmployeeById = async (req, res) => {
  try {
    const employee = await Employee.findById(
      req.params.id
    )
      .select("-activities -password")
      .populate("createdby", "name email")
      .populate("updatedby", "name email")
      .lean();

    if (
      !employee ||
      employee.is_deleted
    ) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Fix permissions directly
    employee.permissions = fixPermissions(
      employee.permissions || {}
    );

    return res.json({
      success: true,
      data: employee,
    });
  } catch (error) {
    log.error(
      "❌ getEmployeeById error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

exports.getEmployeeActivities = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const category = String(req.query.category || "all").trim();
    const employee = await Employee.findOne({ _id: req.params.id, is_deleted: false }).select("activities").lean();
    if (!employee) return res.status(404).json({ success: false, message: "Employee not found" });
    const activities = Array.isArray(employee.activities) ? employee.activities : [];
    const categories = [...new Set(activities.map((activity) => activity.category).filter(Boolean))].sort();
    const matching = activities
      .filter((activity) => !category || category === "all" || activity.category === category)
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
    const total = matching.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pages);
    const pageActivities = await healActivityPerformers(matching.slice((safePage - 1) * limit, safePage * limit));
    return res.json({
      success: true,
      data: pageActivities,
      categories,
      pagination: { total, page: safePage, limit, pages, hasNext: safePage < pages, hasPrev: safePage > 1 },
    });
  } catch (error) {
    log.error("getEmployeeActivities error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to load employee activity" });
  }
};

// =====================================================
// CREATE EMPLOYEE
// =====================================================

exports.createEmployee = async (req, res) => {
  try {
    const { assertWithinLimit } = require("../utils/planLimits");
    const planBlock = await assertWithinLimit("staff");
    if (planBlock) {
      return res.status(planBlock.status).json({ success: false, code: planBlock.code || "PLAN_LIMIT_REACHED", kind: "staff", message: planBlock.message });
    }

    const {
      name,
      email,
      password,
      phone,
      department,
      role = "staff",
      status = "active",
      permissions,
      username,
      avatar,
      preferences,
    } = req.body;

    // Owner role (storehandler) form se assign nahi ho sakta
    if (!ASSIGNABLE_ROLES.includes(String(role || "").toLowerCase())) {
      return res.status(400).json({ success: false, message: "Invalid role." });
    }

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required",
      });
    }

    let sanitizedPhone = "";
    if (phone) {
      const phoneResult = validatePhone(phone, { min: 6, max: 15 });
      if (!phoneResult.valid) {
        return res.status(400).json({ success: false, message: phoneResult.message });
      }
      sanitizedPhone = phoneResult.sanitized;
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check employee email uniqueness (not User)
    const existingEmployee = await Employee.findOne({
      email: normalizedEmail,
    });
    if (existingEmployee) {
      return res.status(400).json({
        success: false,
        message: "Email already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const performerId = req.user?._id || req.user?.id || null;
    const performerName = req.user?.name || "Admin";

    const emailPrefix = normalizedEmail
      .split("@")[0]
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase();
    const autoUsername = username || `${emailPrefix}_${Date.now().toString(36)}`;

    const usernameExists = await Employee.findOne({ username: autoUsername });
    const finalUsername = usernameExists
      ? `${autoUsername}_${Math.random().toString(36).substring(2, 6)}`
      : autoUsername;

    // ✅ Naye employee ko default store se link karo
    // taake uski profile me store name / address blank na aaye
    // Current store host only — pehle Store.findOne() bina context ke kisi bhi store
    // ko pakad sakta tha (optimizeplan.md §2.3).
    const defaultStoreId = req.store?._id || null;
    if (!defaultStoreId) {
      return res.status(400).json({ success: false, message: "Store context is required to create an employee." });
    }
    let avatarUrl = "";
    try {
      avatarUrl = (await persistAvatar(req, avatar)) || "";
    } catch (avatarError) {
      return res.status(400).json({ success: false, message: `Profile picture: ${avatarError.message}` });
    }

    const employeeCode = await nextEmployeeCode();

    const newEmployee = await Employee.create({
      name,
      email: normalizedEmail,
      username: finalUsername,
      password: hashedPassword,
      phone: sanitizedPhone,
      role,
      status,
      avatar: avatarUrl,
      permissions: fixPermissions(permissions || {}),
      preferences: preferences || { darkMode: true, notifications: { email: true, push: true, weekly: true } },
      employeeCode,
      department: department || "",
      storeId: defaultStoreId,
      createdby: performerId,
    });

    await pushActivity(
      newEmployee._id,
      {
        action: `Employee account created by ${performerName}`,
        category: "Employee Management",
        performedBy: performerId,
        performedByName: performerName,
        details: {
          name,
          email: normalizedEmail,
          department,
          role,
        },
      }
    );

    // ⚠️ password hash kabhi response / socket me nahi jana chahiye.
    // Pehle sirf result.userId.password delete hota tha, result.password (bcrypt hash)
    // response aur poore store room ke socket broadcast me ja raha tha.
    const safeEmployee = newEmployee.toObject();
    delete safeEmployee.password;
    delete safeEmployee.activities;
    const result = { ...safeEmployee, userId: { ...safeEmployee } };

    if (req.io) {
      req.io.emit("employeeCreated", {
        success: true,
        data: result,
      });
    }

    return res.json({
      success: true,
      message: "Employee created",
      data: result,
    });
  } catch (error) {
    log.error("❌ createEmployee error:", error.message);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// UPDATE EMPLOYEE
// =====================================================

exports.updateEmployee = async (req, res) => {
  try {
    const id = req.params.id;
    const updates = req.body || {};

    const currentUserId = (
      req.user?._id ||
      req.user?.id ||
      ""
    ).toString();

    const employee = await Employee.findById(id);

    if (
      !employee ||
      employee.is_deleted
    ) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const targetEmployeeId = employee._id.toString();

    // Self permission protection
    if (
      currentUserId === targetEmployeeId &&
      updates.permissions &&
      Object.keys(updates.permissions).length
    ) {
      return res.status(403).json({
        success: false,
        message:
          "You cannot modify your own permissions. Please contact an administrator.",
      });
    }

    const performerId = req.user?._id || req.user?.id || null;
    const performerName = req.user?.name || "Admin";
    const changes = [];

    const employeeFields = [
      "department",
      "address",
      "dateOfBirth",
    ];
    const employeeUpdates = {};

    for (const field of employeeFields) {
      if (
        updates[field] !== undefined &&
        String(employee[field] ?? "") !== String(updates[field] ?? "")
      ) {
        changes.push({
          field,
          oldValue: employee[field] || "(empty)",
          newValue: updates[field] || "(empty)",
        });
        employeeUpdates[field] = updates[field];
      }
    }

    // Username: blank = no change; validate format + uniqueness
    if (updates.username !== undefined) {
      const nextUsername = String(updates.username).trim().toLowerCase();
      if (!nextUsername || !/^[a-zA-Z0-9_]+$/.test(nextUsername)) {
        return res.status(400).json({
          success: false,
          message: "Username is required and can only contain letters, numbers, and underscores",
        });
      }
      if (nextUsername !== String(employee.username || "").toLowerCase()) {
        const usernameTaken = await Employee.findOne({
          username: nextUsername,
          _id: { $ne: employee._id },
        });
        if (usernameTaken) {
          return res.status(400).json({
            success: false,
            message: "This username is already taken",
          });
        }
      }
      updates.username = nextUsername;
    }

    const userFields = ["name", "username", "email", "phone", "status", "role", "avatar"];
    const directUpdates = {};

    // Store owner ka role/status change nahi ho sakta; owner role kisi ko assign nahi ho sakta
    if (updates.role !== undefined && !ASSIGNABLE_ROLES.includes(String(updates.role || "").toLowerCase())) {
      return res.status(400).json({ success: false, message: "Invalid role." });
    }
    if (isOwnerRole(employee.role) && ((updates.role !== undefined && String(updates.role) !== employee.role) || (updates.status !== undefined && String(updates.status) !== employee.status))) {
      return res.status(403).json({ success: false, message: "The store owner account cannot be demoted or deactivated." });
    }

    for (const field of userFields) {
      if (
        updates[field] !== undefined &&
        String(employee[field] ?? "") !== String(updates[field] ?? "")
      ) {
        if (field === "phone") {
          const phoneResult = validatePhone(updates[field], { min: 6, max: 15 });
          if (!phoneResult.valid) {
            return res.status(400).json({ success: false, message: phoneResult.message });
          }
          changes.push({
            field,
            oldValue: employee[field] || "(empty)",
            newValue: phoneResult.sanitized || "(empty)",
          });
          directUpdates[field] = phoneResult.sanitized;
        } else if (field === "avatar") {
          // Avatar ek lamba optimized data URL hota hai — activity log me compact rakho
          changes.push({
            field,
            oldValue: employee[field] ? "(previous picture)" : "(empty)",
            newValue: updates[field] ? "(new picture)" : "(empty)",
          });
          // data URL → file (§3.6); DB me sirf /uploads/... URL
          try {
            directUpdates[field] = (await persistAvatar(req, updates[field])) || "";
          } catch (avatarError) {
            return res.status(400).json({ success: false, message: `Profile picture: ${avatarError.message}` });
          }
        } else {
          changes.push({
            field,
            oldValue: employee[field] || "(empty)",
            newValue: updates[field] || "(empty)",
          });
          directUpdates[field] = updates[field];
        }
      }
    }

    // Password
    if (updates.password && String(updates.password).trim()) {
      const currentEmployee = await Employee.findById(id).select("password");
      if (currentEmployee && currentEmployee.password) {
        const samePassword = await bcrypt.compare(String(updates.password), currentEmployee.password);
        if (samePassword) {
          return res.status(400).json({
            success: false,
            message: "New password must be different from your current password.",
          });
        }
      }
      directUpdates.password = await bcrypt.hash(String(updates.password), 10);
      changes.push({ field: "password", oldValue: "••••••", newValue: "••••••" });
    }

    // Permissions
    let permissionsChanged = false;
    const currentPermissions = fixPermissions(employee.permissions || {});

    if (updates.permissions && typeof updates.permissions === "object") {
      const mergedPermissions = fixPermissions({ ...currentPermissions, ...updates.permissions });
      const permissionKeys = [
        "dashboard", "employees", "products", "featuredProducts", "reviews", "brands", "categories", "profile",
        "store", "storeEditor", "discounts", "deals", "bundles", "banners", "manageStock",
        "shipping", "order", "attribute", "vendors", "purchaseOrders", "leads", "quotes", "invoices", "finance",
      ];
      for (const key of permissionKeys) {
        if (currentPermissions[key] !== mergedPermissions[key]) {
          permissionsChanged = true;
          changes.push({
            field: `permission.${key}`,
            oldValue: currentPermissions[key] ? "Enabled" : "Disabled",
            newValue: mergedPermissions[key] ? "Enabled" : "Disabled",
          });
        }
      }
      directUpdates.permissions = mergedPermissions;
    }

    // Updated by
    if (Object.keys(directUpdates).length > 0 || Object.keys(employeeUpdates).length > 0) {
      const finalUpdates = { ...directUpdates, ...employeeUpdates, updatedby: performerId };
      await Employee.findByIdAndUpdate(id, { $set: finalUpdates }, { returnDocument: "after" });
    }

    // Activity
    const actionMsg = changes.length > 0
      ? `${performerName} updated ${changes.map(c => c.field).join(", ")} for ${employee.name}`
      : `${performerName} updated ${employee.name}'s profile`;

    await pushActivity(employee._id, {
      action: actionMsg,
      category: "Employee Management",
      performedBy: performerId,
      performedByName: performerName,
      details: { changes },
    });

    const updatedEmployee = await Employee.findById(id)
      .select("-password -activities") // hash / activity log socket broadcast me nahi
      .populate("createdby", "name email")
      .populate("updatedby", "name email")
      .lean();

    if (updatedEmployee) {
      updatedEmployee.permissions = fixPermissions(updatedEmployee.permissions || {});
    }

    // Socket
    if (req.io) {
      req.io.emit("employeeUpdated", { success: true, data: updatedEmployee });
      req.io.to(`employee:${employee._id}`).emit("employeeUpdated", { success: true, data: updatedEmployee });
      if (permissionsChanged) {
        const permissionPayload = {
          userId: employee._id,
          permissions: updatedEmployee?.permissions || {},
          role: updatedEmployee?.role || "staff",
        };
        req.io.to(`employee:${employee._id}`).emit("permissionsUpdated", permissionPayload);
        req.io.to(`employee:${employee._id}`).emit("authPermissionsUpdated", permissionPayload);
      }
    }

    try {
      require("../utils/principalCache").invalidateEmployee(employee._id);
    } catch (_) { /* cache optional */ }

    return res.json({
      success: true,
      message: "Employee updated successfully",
      data: updatedEmployee,
      permissions: updatedEmployee?.permissions || {},
      permissionsChanged,
    });
  } catch (error) {
    log.error("❌ updateEmployee error:", error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// =====================================================
// DELETE EMPLOYEE - SOFT DELETE
// =====================================================

exports.deleteEmployee = async (
  req,
  res
) => {
  try {
    const employee =
      await Employee.findById(
        req.params.id
      );

    if (!employee) {
      return res.status(404).json({
        success: false,
        message:
          "Employee not found",
      });
    }

    // Store owner (storehandler) delete nahi ho sakta — store usi ka hai
    if (isOwnerRole(employee.role)) {
      return res.status(403).json({
        success: false,
        message: "The store owner account cannot be deleted.",
      });
    }

    const performerId =
      req.user?._id ||
      req.user?.id ||
      null;

    employee.is_deleted = true;
    employee.deleted_at = new Date();
    employee.updatedby = performerId;

    await employee.save();
    try {
      require("../utils/principalCache").invalidateEmployee(employee._id);
    } catch (_) { /* cache optional */ }

    if (req.io) {
      req.io.emit(
        "employeeDeleted",
        {
          success: true,
          data: {
            id: req.params.id,
          },
        }
      );
    }

    return res.json({
      success: true,
      message:
        "Employee deleted",
    });
  } catch (error) {
    log.error(
      "❌ deleteEmployee error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// TOGGLE STATUS
// =====================================================

exports.toggleStatus = async (
  req,
  res
) => {
  try {
    const employee =
      await Employee.findById(
        req.params.id
      );

    if (
      !employee ||
      employee.is_deleted
    ) {
      return res.status(404).json({
        success: false,
        message:
          "Employee not found",
      });
    }

    const oldStatus = employee.status;
    const newStatus =
      oldStatus === "active"
        ? "inactive"
        : "active";

    const performerId =
      req.user?._id ||
      req.user?.id ||
      null;

    const performerName =
      req.user?.name ||
      "Admin";

    // Update directly on employee
    employee.status = newStatus;
    employee.updatedby = performerId;
    await employee.save();

    await pushActivity(
      employee._id,
      {
        action: `${performerName} ${
          newStatus === "active"
            ? "activated"
            : "deactivated"
        } ${employee.name}'s account`,
        category:
          "Employee Management",
        performedBy:
          performerId,
        performedByName:
          performerName,
        details: {
          previousStatus:
            oldStatus,
          newStatus,
        },
      }
    );

    const updated =
      await Employee.findById(
        req.params.id
      )
        .select("-password -activities") // hash / activity log socket broadcast me nahi
        .populate("createdby", "name email")
        .populate("updatedby", "name email")
        .lean();

    if (req.io) {
      req.io.emit(
        "employeeStatusToggled",
        {
          success: true,
          data: updated,
        }
      );

      req.io
        .to(
          `employee:${employee._id}`
        )
        .emit(
          "employeeStatusToggled",
          {
            success: true,
            data: updated,
          }
        );
    }

    return res.json({
      success: true,
      message:
        "Status toggled",
      data: updated,
    });
  } catch (error) {
    log.error(
      "❌ toggleStatus error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
