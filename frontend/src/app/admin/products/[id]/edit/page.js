"use client";

import { useParams } from "next/navigation";
import ProductEditorPage from "@/components/admin/ProductEditorPage";

export default function EditProductPage() {
  const params = useParams();
  return <ProductEditorPage mode="edit" productId={params?.id} />;
}
