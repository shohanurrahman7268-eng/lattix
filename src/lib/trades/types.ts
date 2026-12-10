import { z } from "zod";

export const assetClasses = ["crypto", "stock", "forex"] as const;
export const markets = ["spot", "futures"] as const;
export const sides = ["long", "short"] as const;

function refineTrade(
  trade: { exit: number | null; closedAt: string | null; openedAt: string },
  ctx: z.RefinementCtx,
) {
  const hasExit = trade.exit != null;
  const hasClose = trade.closedAt != null;
  if (hasExit !== hasClose) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A closed trade needs both an exit price and a close time.",
      path: ["exit"],
    });
  }
  if (trade.closedAt && trade.openedAt && Date.parse(trade.closedAt) < Date.parse(trade.openedAt)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Close time is earlier than open time.",
      path: ["closedAt"],
    });
  }
}

const tradeObject = z.object({
  id: z.string().uuid(),
  asset: z.string().trim().min(1, "Asset is required.").max(32),
  assetClass: z.enum(assetClasses),
  market: z.enum(markets),
  side: z.enum(sides),
  entry: z.number().positive("Entry must be greater than zero.").finite(),
  exit: z.number().positive("Exit must be greater than zero.").finite().nullable(),
  size: z.number().positive("Size must be greater than zero.").finite(),
  leverage: z.number().min(1).max(200).finite(),
  fees: z.number().min(0).finite(),
  stopLoss: z.number().positive().finite().nullable(),
  takeProfit: z.number().positive().finite().nullable(),
  openedAt: z.string().datetime(),
  closedAt: z.string().datetime().nullable(),
  strategy: z.string().trim().max(64),
  emotion: z.string().trim().max(64),
  mistake: z.string().trim().max(64),
  notes: z.string().max(5000),
  screenshot: z.string().max(1_500_000).nullable(),
  coinId: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/)
    .max(80)
    .nullable()
    .optional(),
});

export const tradeSchema = tradeObject.superRefine(refineTrade);

export const tradeImportSchema = tradeObject.omit({ id: true, screenshot: true }).superRefine(refineTrade);

export type Trade = z.infer<typeof tradeSchema>;

export interface TradeMath {
  status: "open" | "closed";
  pnl: number | null;
  pnlPct: number | null;
  rMultiple: number | null;
  notional: number;
  margin: number;
}
