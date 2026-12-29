"use client";

import { FormEvent, useState } from "react";
import { Button, Card, CardTitle } from "@/components/ui/primitives";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { useCan } from "@/lib/auth/access";

export function ClientPrice() {
  const canEdit = useCan()("finance.edit");
  const pricing = useResource(() => adminApi.clientRate());
  const [clientRateDraft, setClientRate] = useState<string | null>(null);
  const clientRate = clientRateDraft ?? (pricing.data?.rate_per_audio_minute != null ? String(pricing.data.rate_per_audio_minute) : "");
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceMessage, setPriceMessage] = useState<string | null>(null);
  if (pricing.loading && !pricing.data) return <LoadingCard rows={2} />;
  if (pricing.error || !pricing.data) return <ErrorCard error={pricing.error} onRetry={pricing.reload} />;

  async function saveClientRate(e: FormEvent) {
    e.preventDefault();
    setPriceBusy(true);
    setPriceMessage(null);
    try {
      await adminApi.setClientRate(clientRate);
      pricing.reload();
      setPriceMessage("Client rate saved. New estimates and orders use it.");
    } catch {
      setPriceMessage("Could not save the client rate.");
    } finally {
      setPriceBusy(false);
    }
  }

  return (
    <><Card>
      <CardTitle>Client price per audio minute</CardTitle>
      <form onSubmit={saveClientRate} className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 text-sm font-medium text-navy">
          Rate (USD / audio minute)
          <input
            type="number"
            min="0"
            placeholder="0.00"
            step="0.0001"
            value={clientRate}
            onChange={(e) => setClientRate(e.target.value)}
            readOnly={!canEdit}
            required
            className="mt-1 block w-full rounded-btn border border-line bg-surface px-3 py-2"
          />
        </label>
        {canEdit && <Button type="submit" disabled={priceBusy || !clientRate || !Number.isFinite(Number(clientRate))}>
          {priceBusy ? "Saving…" : "Save client rate"}
        </Button>}
      </form>
      {priceMessage && <p role="status" className="mt-2 text-sm text-navy">{priceMessage}</p>}
    </Card><DocumentRates /></>
  );
}

function DocumentRates(){
  const can=useCan(), rates=useResource(()=>api<Record<string,string|null>>("/admin/commercial-settings/document-rates"));
  const [notice,setNotice]=useState("");
  return <Card><CardTitle>Optional document rates</CardTitle><form className="flex flex-wrap items-end gap-3" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/admin/commercial-settings/document-rates",{method:"PUT",body:JSON.stringify({proofreading_per_page:f.get("proofreading")||null,redaction_per_page:f.get("redaction")||null})});rates.reload();setNotice("Saved");}catch{setNotice("Could not save rates");}}}>
  <label className="text-sm">Proofreading / page<input key={rates.data?.proofreading_per_page??"p"} defaultValue={rates.data?.proofreading_per_page??""} name="proofreading" type="number" min="0" step="0.0001" className="mt-1 block rounded-btn border border-line px-3 py-2"/></label>
  <label className="text-sm">Redaction / page<input key={rates.data?.redaction_per_page??"r"} defaultValue={rates.data?.redaction_per_page??""} name="redaction" type="number" min="0" step="0.0001" className="mt-1 block rounded-btn border border-line px-3 py-2"/></label>
  {can("finance.edit")&&<Button>Save rates</Button>}{notice&&<span role="status" className="text-xs">{notice}</span>}</form></Card>;
}
