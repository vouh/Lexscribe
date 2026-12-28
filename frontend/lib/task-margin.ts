/** Calculate the displayed client price minus this task's worker pay in cents. */
export function taskMargin(task: {
  client_price?: { amount: string; currency: string } | null;
  estimated_pay: number;
  pay_currency: string;
  company_owned?: boolean;
}): { amount: string; currency: string } | null {
  const price = task.client_price;
  if (!price || task.company_owned || price.currency.trim().toUpperCase() !== task.pay_currency.trim().toUpperCase()) return null;
  const client = Number(price.amount);
  if (!Number.isFinite(client) || !Number.isFinite(task.estimated_pay)) return null;
  const cents = Math.round(client * 100) - Math.round(task.estimated_pay * 100);
  return { amount: (cents / 100).toFixed(2), currency: price.currency };
}
