import { useState, useEffect, useRef } from 'react';
import { Sparkles, ChevronDown } from 'lucide-react';
import { availableModels, modelChoices, generate, providers, professionalFacts, questionFor, type Provider, type Question } from '@/lib/ai';
import type { Profile, ScannedField } from '@/lib/types';

interface Props {
  profile: Profile;
  rows: {key:string; field:ScannedField}[];
  busy:boolean;
  apply:(values:Record<string,string>)=>void;
}
export function AiPanel({profile,rows,busy,apply}:Props) {
  const [provider,setProvider] = useState<Provider>('OpenAI');
  const [models,setModels] = useState(modelChoices.OpenAI);
  const [model,setModel] = useState<string>(()=>localStorage.getItem('jobfill.model.OpenAI') || providers.OpenAI[1]);
  const [listing,setListing] = useState(false);
  const listId = useRef(0);
  function resetModels(name:Provider) {
    listId.current++;
    setListing(false);
    setModels(modelChoices[name]);
    setModel(name==='Custom'?'':localStorage.getItem('jobfill.model.'+name) || providers[name][1]);
  }
  async function listModels(){
    const id=++listId.current;
    setListing(true);setError('');
    try {
      const ids=await availableModels(provider,endpoint,key.trim());
      if (id!==listId.current) return;
      setModels(ids);
      setModel(ids.includes(model)?model:ids[0]!);
    } catch {
      if (id===listId.current) setError('Could not load models. Check the key and browser access to /models.');
    } finally {
      if (id===listId.current) setListing(false);
    }
  }
  const [endpoint,setEndpoint] = useState('');
  const [key,setKey] = useState('');
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [answers,setAnswers] = useState<Record<string,string>>({});
  const [excluded,setExcluded] = useState<string[]>([]);
  const questions = rows.map(row=>questionFor(row.key,row.field)).filter((q):q is Question=>!!q);
  const payload = {facts:professionalFacts(profile),questions:questions.filter(q=>!excluded.includes(q.id))};
  const snapshot = JSON.stringify(payload);
  const sequence = useRef(0);
  useEffect(()=>{
    sequence.current++;
    setAnswers({}); setLoading(false); setError('');
  },[snapshot,provider,endpoint,model,key]);
  async function ask() {
    const request = ++sequence.current;
    setLoading(true); setError(''); setAnswers({});
    try {
      const result = await generate(provider,endpoint,model.trim(),key.trim(),payload);
      if (sequence.current !== request) return;
      setAnswers(result);
      if (!Object.keys(result).length) setError('No supported answers. Add relevant experience or skills to Profile.');
    } catch (e) {
      if (sequence.current !== request) return;
      const status = e instanceof Error && /^HTTP \d+$/.test(e.message) ? e.message + '. ' : '';
      setError(status+'Check your key, model, quota and HTTPS endpoint. The provider must accept browser requests and return JSON.');
    } finally {
      if (sequence.current === request) setLoading(false);
    }
  }
  const selected = Object.fromEntries(Object.entries(answers).filter(([,v])=>v.trim()));
  return <details className="ai">
    <summary><Sparkles size={18}/> AI autofill <small>{questions.length} eligible</small><ChevronDown size={15}/></summary>
    <div className="ai-body">
      <label>Provider<select className="input" value={provider} onChange={e=>{
        const name = e.target.value as Provider;
        setKey(''); setEndpoint(''); setProvider(name); resetModels(name);
      }}>{Object.keys(providers).map(p=><option key={p} value={p}>{p==='Custom'?'Custom · OpenAI compatible':p}</option>)}</select></label>
      {provider==='Custom' && <label>Trusted HTTPS chat completions URL<input className="input" value={endpoint}
        placeholder="https://host/v1/chat/completions" onChange={e=>{setKey('');setEndpoint(e.target.value);resetModels(provider)}}/></label>}
      <label>Model<select className="input" value={model} onChange={e=>{
        setModel(e.target.value);
        if(provider!=='Custom') localStorage.setItem('jobfill.model.'+provider,e.target.value);
      }}>
        {!models.length && <option value="">Load models after entering your key</option>}
        {Array.from(new Set([...models,model])).filter(Boolean).map(id=><option key={id}>{id}</option>)}
      </select></label>
      <label>API key · cleared when panel closes<input className="input" type="password" autoComplete="off"
        value={key} onChange={e=>{listId.current++;setListing(false);setKey(e.target.value)}} placeholder="Paste your own key"/></label>
      {key && <div style={{display:'flex',justifyContent:'space-between'}}>
        <button className="memory-link" disabled={listing || (provider==='Custom'&&!endpoint.startsWith('https://'))}
          onClick={listModels}>{listing?'Loading…':'Load provider models'}</button>
        <button className="memory-link" onClick={()=>{setKey('');resetModels(provider)}}>Clear key</button>
      </div>}
      <div>Generate sends the checked questions and career details below to <strong>{providers[provider][0] || endpoint || 'your endpoint'}</strong>. Provider fees may apply.</div>
      <details><summary>Preview shared data</summary><pre>{JSON.stringify(payload,null,2)}</pre></details>
      {!questions.length && <span>No unanswered eligible questions. Scan a form to find more.</span>}
      {!Object.keys(payload.facts).length && <span>Add education, skills or experience in Profile first.</span>}
      {questions.map(q=><label key={q.id}><input type="checkbox" checked={!excluded.includes(q.id)}
        onChange={e=>setExcluded(e.target.checked?excluded.filter(id=>id!==q.id):[...excluded,q.id])}/> {q.question}</label>)}
      <button className="btn btn-primary" disabled={busy||loading||!key.trim()||!model.trim()||!payload.questions.length||
        !Object.keys(payload.facts).length||(provider==='Custom'&&!endpoint.startsWith('https://'))} onClick={ask}>
        {loading?'Drafting…':'Generate answers'}</button>
      {error && <div role="alert">{error}</div>}
      {Object.keys(answers).length>0 && <>
        <strong>Review drafts · clear an answer to skip it</strong>
        {payload.questions.filter(q=>q.id in answers).map(q=><label key={q.id}>{q.question}
          <textarea className="input" rows={3} value={answers[q.id]} maxLength={4000}
            onChange={e=>setAnswers({...answers,[q.id]:e.target.value})}/></label>)}
        <button className="btn btn-primary" disabled={busy||!Object.keys(selected).length}
          onClick={()=>apply(selected)}>Fill {Object.keys(selected).length} AI answers</button>
      </>}
    </div>
  </details>;
}
