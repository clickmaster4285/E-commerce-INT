"use client";

import FallbackImage from "@/components/common/FallbackImage";
import AccountPageHeader from "@/components/user/AccountPageHeader";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { reviewApi } from "@/apis/user/reviewApi";
import { orderApi } from "@/apis/user/orderApi";
import { CalendarDays, Loader2, MessageSquareText, Package, Pencil, Play, Star, Trash2 } from "lucide-react";
import { useLocalized } from "@/i18n/localize";
import { useTranslation } from "@/i18n/LanguageProvider";

const API_ORIGIN = process.env.NEXT_PUBLIC_SERVERURL?.replace(/\/api\/?$/, "");
const mediaUrl = (value) => {
  const raw = typeof value === "string" ? value : value?.img_url;
  return !raw ? "" : raw.startsWith("http") ? raw : `${API_ORIGIN}${raw.startsWith("/") ? raw : `/${raw}`}`;
};
const dateLabel = (value, locale) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "";
  const formattedLocale = locale === "ur" ? "ur-PK" : locale === "zh" ? "zh-CN" : locale === "pt" ? "pt-PT" : locale;
  return new Date(value).toLocaleDateString(formattedLocale, { month: "short", day: "numeric", year: "numeric" });
};
const productIdOf = (value) => String(value?._id || value || "");

function ReviewMedia({ images = [], videos = [] }) {
  const { t } = useTranslation();
  const media = [
    ...images.map((item) => ({ type: "image", url: mediaUrl(item.img_url) })),
    ...videos.map((item) => ({ type: "video", url: mediaUrl(item.video_url) })),
  ].filter((item) => item.url);
  if (!media.length) return null;
  return (
    <div className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label={t("admin.reviews.ui.media")}>
      {media.map((item, index) => (
        <a key={`${item.type}-${index}`} href={item.url} target="_blank" rel="noreferrer" data-sf-part="thumb" className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-user-line bg-user-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-user-accent">
          {item.type === "video" ? <><video src={item.url} muted preload="metadata" className="h-full w-full object-cover" /><span className="absolute inset-0 grid place-items-center bg-black/25"><Play size={17} className="fill-white text-white" /></span></> : <FallbackImage src={item.url} alt={`Review media ${index + 1}`} className="h-full w-full object-cover" />}
        </a>
      ))}
    </div>
  );
}

export default function MyReviews() {
  const { locale, t } = useTranslation();
  const { fieldOf, reviewTextOf, text } = useLocalized();
  const queryClient = useQueryClient();
  const { data: reviews = [], isLoading, isError } = useQuery({ queryKey: ["myReviews"], queryFn: reviewApi.mine });
  const { data: orders = [] } = useQuery({ queryKey: ["myOrders"], queryFn: orderApi.myOrders });
  const orderItems = orders.flatMap((order) => (order.items || []).map((item) => ({ order, item })));
  const removeReview = async (review) => {
    const confirmMessage = `${t("admin.shared.deleteDialog.titleOne", { name: reviewTextOf(review, "title") || t("admin.reviews.ui.review") })} ${t("admin.shared.deleteDialog.body")}`;
    if (!window.confirm(confirmMessage)) return;
    try {
      await reviewApi.remove(review._id);
      await queryClient.invalidateQueries({ queryKey: ["myReviews"] });
      toast.success(t("admin.shared.toast.deleted"));
    } catch (error) {
      toast.error(t("admin.shared.toast.deleteFailed"));
    }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-1 border-b border-user-line pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0"><p data-sf-part="badge" className="text-[0.625rem] font-black uppercase tracking-[0.16em] text-user-accent">{t("admin.reviews.ui.managementTitle")}</p><h1 data-sf-part="pageTitle" className="mt-1 break-words text-2xl font-black tracking-tight text-user-fg sm:text-3xl">{t("admin.nav.item.reviews")}</h1><p data-sf-part="text" className="mt-1 break-words text-sm text-user-fg-muted">{t("admin.reviews.ui.managementSubtitle")}</p></div>
        {!isLoading && !isError && <span data-sf-part="statusPill" className="inline-flex w-fit shrink-0 items-center rounded-full border border-user-line bg-user-card px-3 py-1 text-xs font-bold text-user-fg-secondary">{reviews.length} · {t("admin.reviews.ui.totalReviews")}</span>}
      </header>

      {isLoading ? <div className="flex min-h-48 items-center justify-center"><Loader2 size={26} className="animate-spin text-user-accent" /></div>
        : isError ? <div data-sf-part="emptyState" className="rounded-2xl border border-user-line bg-user-card p-8 text-center text-sm text-user-fg-muted">{t("admin.reviews.ui.loadFailed")}</div>
          : reviews.length === 0 ? <div data-sf-part="emptyState" className="rounded-2xl border border-dashed border-user-line bg-user-card px-5 py-12 text-center"><MessageSquareText size={28} className="mx-auto text-user-fg-subtle" /><h2 data-sf-part="sectionTitle" className="mt-3 font-bold text-user-fg">{t("admin.reviews.ui.noReviews")}</h2><Link href="/orders" data-sf-part="primaryButton" className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-user-accent px-4 py-2 text-sm font-bold text-user-accent-fg">{t("admin.nav.item.orders")}</Link></div>
            : <div className="space-y-4">{reviews.map((review) => {
              const pid = productIdOf(review.product_id);
              const match = orderItems.find(({ item }) => productIdOf(item.product_id) === pid);
              const productName = text(match?.item?.name, match?.item?.translations?.name) || fieldOf(review.product_id, "name") || t("common.product");
              const displayResponse = review.storeResponse?.message
                ? { ...review.storeResponse, message: reviewTextOf(review, "storeResponse.message") }
                : review.storeResponse;
              const productImage = mediaUrl(match?.item?.image || review.product_id?.image || "");
              const published = review.status === "hidden" ? t("admin.reviews.ui.hidden") : t("admin.shared.status.published");
              return <article key={review._id} data-sf-part="panel" className="overflow-hidden rounded-2xl border border-user-line bg-user-card shadow-sm transition hover:border-user-accent/30">
                <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-[150px_minmax(0,1fr)_148px] md:gap-5">
                  <div className="flex gap-3 md:block">
                    <Link href={pid ? `/product/${pid}` : "/orders"} data-sf-part="lineImage" className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-user-line bg-user-hover sm:h-24 sm:w-24 md:h-[150px] md:w-[150px]">
                      <FallbackImage src={productImage} alt={productName} className="h-full w-full object-cover" />
                    </Link>
                    <div className="min-w-0 self-center md:mt-2"><Link href={pid ? `/product/${pid}` : "/orders"} data-sf-part="lineName" className="break-words text-sm font-bold text-user-fg hover:text-user-accent">{productName}</Link><p data-sf-part="pageText" className="mt-1 flex flex-wrap gap-1 text-xs text-user-fg-muted">{t("admin.shared.label.createdAt")} <span className="text-user-fg-secondary">{dateLabel(match?.order?.created_at || match?.order?.order_date, locale)}</span></p></div>
                  </div>
                  <div className="min-w-0 border-t border-user-line pt-4 md:border-0 md:pt-1">
                    <div className="flex flex-wrap items-center gap-2"><span data-sf-part="rating" className="inline-flex items-center gap-0.5 text-amber-500" aria-label={t("admin.reviews.ui.starsCount", { value: review.rating })}>{[1,2,3,4,5].map((star) => <Star key={star} size={16} className={star <= review.rating ? "fill-current" : "text-user-fg-subtle"} />)}</span><span data-sf-part="badge" className="break-words rounded-full border border-user-success/30 bg-user-success/10 px-2.5 py-1 text-[0.625rem] font-bold text-user-success">{t("admin.reviews.ui.starsCount", { value: review.rating })}</span></div>
                    {review.title && <h2 data-sf-part="sectionTitle" className="mt-3 break-words text-base font-bold text-user-fg">{reviewTextOf(review, "title")}</h2>}
                    {review.comment && <p data-sf-part="pageText" className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-user-fg-secondary">{reviewTextOf(review, "comment")}</p>}
                    <p data-sf-part="pageText" className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-user-fg-muted"><CalendarDays size={13} />{dateLabel(review.created_at, locale)}</p>
                    <ReviewMedia images={review.images} videos={review.videos} />
                    {displayResponse?.message ? <div data-sf-part="infoBox" className="mt-4 rounded-xl border border-user-accent/20 bg-user-accent/5 p-3.5"><div data-sf-part="infoTitle" className="flex flex-wrap items-center gap-2 break-words text-xs font-bold text-user-accent"><MessageSquareText size={14} /> {t("admin.reviews.detail.storeResponse")}</div><p data-sf-part="infoText" className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-user-fg-secondary">{displayResponse.message}</p>{review.storeResponse.responded_at ? <p className="mt-2 text-[0.625rem] text-user-fg-muted">{dateLabel(review.storeResponse.responded_at, locale)}</p> : null}</div> : null}
                  </div>
                  <div className="flex flex-row items-center justify-between gap-3 border-t border-user-line pt-3 md:flex-col md:items-stretch md:justify-start md:border-0 md:pt-1">
                    <span data-sf-part="statusPill" className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.625rem] font-bold ${published === "Published" ? "border-user-success/30 bg-user-success/10 text-user-success" : "border-amber-400/30 bg-amber-400/10 text-amber-500"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{published}</span>
                    <div className="flex flex-wrap gap-2 md:mt-1 md:flex-col"><Link href={pid ? `/product/${pid}?editReview=1` : "/orders"} data-sf-part="secondaryButton" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-user-line px-3 py-2 text-xs font-bold text-user-fg transition hover:border-user-accent/50 hover:text-user-accent"><Pencil size={14} /> {t("admin.shared.action.edit")}</Link><button type="button" onClick={() => removeReview(review)} data-sf-part="dangerButton" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-user-danger/25 px-3 py-2 text-xs font-bold text-user-danger transition hover:bg-user-danger/10"><Trash2 size={14} /> {t("admin.shared.action.delete")}</button></div>
                  </div>
                </div>
              </article>;
            })}</div>}
    </section>
  );
}
