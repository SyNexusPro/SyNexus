/**
 * Marketing-AI pricing copy — keep in sync with src/config/proPricing.ts
 * and lib/server/membership/policy.ts (COMPLIMENTARY_TRIAL_DAYS = 30).
 */
export const NEXT_LEVEL_PRICE_USD = 10;
export const PANTHEON_PRICE_USD = 20;
/** @deprecated Alias for Next Level entry price — prefer NEXT_LEVEL_PRICE_USD. */
export const PRO_PRICE_USD = NEXT_LEVEL_PRICE_USD;
/** One-time complimentary Next Level grant length (not a store subscription trial). */
export const PRO_TRIAL_DAYS = 30;

export const PRO_LINE = `Next Level · $${NEXT_LEVEL_PRICE_USD}/mo · Pantheon · $${PANTHEON_PRICE_USD}/mo · cancel anytime`;

/** Full offer for captions, video end cards, and blog copy. */
export const TRIAL_OFFER_LINE = `${PRO_TRIAL_DAYS}-day complimentary Next Level when eligible · no card · then $${NEXT_LEVEL_PRICE_USD}/mo or Pantheon at $${PANTHEON_PRICE_USD}/mo · cancel anytime`;

export const TRIAL_OFFER_SHORT = `${PRO_TRIAL_DAYS}-day Next Level grant · no card · $${NEXT_LEVEL_PRICE_USD}/mo after`;

export const TRIAL_OFFER_SOCIAL = `${PRO_TRIAL_DAYS}-day complimentary Next Level when eligible · then $${NEXT_LEVEL_PRICE_USD}/mo or Pantheon $${PANTHEON_PRICE_USD}/mo · cancel anytime`;
