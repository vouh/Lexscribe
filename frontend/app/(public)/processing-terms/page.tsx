"use client";
import {api} from '@/lib/api/client';
import {useResource} from '@/lib/api/use-resource';
import {Card} from '@/components/ui/primitives';
import {ErrorCard,LoadingCard} from '@/components/ui/states';
export default function ProcessingTerms(){const {data,error,loading,reload}=useResource(()=>api<{version:string|null;wording:string|null;countries:string[]}>('/public/processing-terms'));if(loading)return <LoadingCard rows={4}/>;if(error)return <ErrorCard error={error} onRetry={reload}/>;return <div className="mx-auto max-w-4xl px-5 py-10"><Card><h1 className="font-display text-2xl">Processing terms</h1>{data?.wording?<><p className="mt-4 whitespace-pre-wrap">{data.wording}</p><p className="mt-4 text-sm">Processing locations: {data.countries.join(', ')}</p><p className="mt-2 text-xs text-muted">Version {data.version}</p></>:<p className="mt-4">Contact our team for the approved processing terms and permitted locations.</p>}</Card></div>;}
