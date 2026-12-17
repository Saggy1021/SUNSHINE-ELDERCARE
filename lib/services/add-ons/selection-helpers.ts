export interface SelectedPublicAddOn {
  addOnId: string;
  slug?: string;
  durationMonths?: number | null;
  quantity?: number;
}

/**
 * Encodes selected add-ons with their duration or hourly quantity into a compact,
 * URL-safe token: `idOrSlug~duration~qty|idOrSlug~duration~qty`.
 */
export function encodeAddOnConfigParam(items: SelectedPublicAddOn[]): string {
  if (!Array.isArray(items) || items.length === 0) return "";
  return items
    .filter((i) => i && i.addOnId)
    .map((i) => {
      const id = encodeURIComponent(String(i.addOnId).trim());
      const dur =
        i.durationMonths !== null && i.durationMonths !== undefined
          ? Math.max(0, Math.floor(Number(i.durationMonths)))
          : 0;
      const qty = Math.max(1, Math.floor(Number(i.quantity || 1)));
      return `${id}~${dur}~${qty}`;
    })
    .join("|");
}

/**
 * Decodes both structured `addOnConfig` and backward-compatible comma-separated `addOns`
 * URL parameters without dropping any selection.
 */
export function decodeAddOnConfigParam(
  rawConfig?: string | null,
  rawAddOns?: string | null
): SelectedPublicAddOn[] {
  const byId = new Map<string, SelectedPublicAddOn>();

  if (typeof rawAddOns === "string" && rawAddOns.trim()) {
    for (const token of rawAddOns.split(",")) {
      const id = token.trim();
      if (id && !byId.has(id)) {
        byId.set(id, { addOnId: id, durationMonths: null, quantity: 1 });
      }
    }
  }

  if (typeof rawConfig === "string" && rawConfig.trim()) {
    for (const entry of rawConfig.split("|")) {
      const parts = entry.split("~");
      const id = decodeURIComponent((parts[0] || "").trim());
      if (!id) continue;
      const durRaw = parts[1] !== undefined ? parseInt(parts[1], 10) : 0;
      const qtyRaw = parts[2] !== undefined ? parseInt(parts[2], 10) : 1;
      byId.set(id, {
        addOnId: id,
        durationMonths: Number.isFinite(durRaw) && durRaw > 0 ? durRaw : null,
        quantity: Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1,
      });
    }
  }

  return Array.from(byId.values());
}

/**
 * Extracts subscription + add-on query parameters carried inside a callbackUrl
 * (e.g. `/dashboard/renew?plan=shield-shine&variant=COUPLE&duration=6&addOns=...&addOnConfig=...`)
 */
export function extractSubscriptionParamsFromCallback(
  callbackUrl?: string | null
): {
  isRenewalFlow: boolean;
  isCheckoutFlow: boolean;
  planSlug: string | null;
  variant: "SINGLE" | "COUPLE" | null;
  duration: number | null;
  addOnIdsRaw: string | null;
  addOnConfigRaw: string | null;
  selections: SelectedPublicAddOn[];
} {
  const empty = {
    isRenewalFlow: false,
    isCheckoutFlow: false,
    planSlug: null,
    variant: null,
    duration: null,
    addOnIdsRaw: null,
    addOnConfigRaw: null,
    selections: [],
  };

  if (!callbackUrl || !callbackUrl.startsWith("/")) return empty;

  try {
    const u = new URL(callbackUrl, "https://www.sunshineeldercare.in");
    const isRenewalFlow = u.pathname.startsWith("/dashboard/renew");
    const isCheckoutFlow = u.pathname.startsWith("/checkout");
    const planSlug = u.searchParams.get("plan");
    const vRaw = u.searchParams.get("variant")?.toUpperCase();
    const variant = vRaw === "COUPLE" ? "COUPLE" : vRaw === "SINGLE" ? "SINGLE" : null;
    const durParsed = u.searchParams.get("duration")
      ? parseInt(u.searchParams.get("duration")!, 10)
      : NaN;
    const duration = [1, 3, 6, 12].includes(durParsed) ? durParsed : null;
    const addOnIdsRaw = u.searchParams.get("addOns");
    const addOnConfigRaw = u.searchParams.get("addOnConfig");
    const selections = decodeAddOnConfigParam(addOnConfigRaw, addOnIdsRaw);
    return {
      isRenewalFlow,
      isCheckoutFlow,
      planSlug,
      variant,
      duration,
      addOnIdsRaw,
      addOnConfigRaw,
      selections,
    };
  } catch {
    return empty;
  }
}
