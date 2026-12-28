import {it, expect, vi, afterEach} from 'vitest';
import {generate, parseAnswers, professionalFacts, questionFor} from '../ai';
import {createEmptyProfile} from '../profile';
import type {ScannedField} from '../types';
const field = {kind:'text',label:'Describe your strengths',options:[],inputType:'text'} as unknown as ScannedField;
const q = questionFor('0:f1',field)!;
const payload = {facts:{skills:'Java'},questions:[q]};
afterEach(()=>{vi.unstubAllGlobals()});
it('restricts shared facts and skips manual, existing and sensitive fields',()=>{
  expect(professionalFacts({...createEmptyProfile(),email:'hidden',skills:'Java',desiredSalary:'500'})).toEqual(payload.facts);
  for(const patch of [{currentValue:'text'},{sensitive:true},{kind:'file' as const},{label:'Salary'},{manualReason:'skip'}])
    expect(questionFor('x',{...field,...patch})).toBeNull();
});
it('ignores unrequested answers and invalid choices',()=>{
  expect(parseAnswers('{"0:f1":"Maybe","bad":"123"}',[{...q,choices:['Yes','No']}])).toEqual({});
});
it('blocks plaintext endpoints',async()=>{
  await expect(generate('Custom','http://example.com','model','secret',payload)).rejects.toThrow('HTTPS');
});
it.each(['Claude','Gemini','OpenAI','Custom','OpenRouter'] as const)('requests and validates %s drafts',async provider=>{
  const text = '{"0:f1":"Java"}';
  const mock = vi.fn(async (_url:string,_options:RequestInit)=>Response.json({choices:[{message:{content:text}}],content:[{type:'text',text}]}));
  vi.stubGlobal('fetch',mock);
  expect(await generate(provider,'https://example.com/chat','model','secret',payload)).toEqual({'0:f1':'Java'});
  const options=mock.mock.calls[0]![1];
  expect(options.body).not.toContain('secret');
  expect(options.redirect).toBe('error');
  expect(JSON.stringify(options.headers)).toContain('secret');
});

it('loads unique model IDs from a custom provider without sending career data',async()=>{
  const mock = vi.fn(async (_url:string,_opts:RequestInit)=>Response.json({data:[{id:'b'},{id:'a'},{id:'a'}]}));
  vi.stubGlobal('fetch',mock);
  const {availableModels}=await import('../ai');
  expect(await availableModels('Custom','https://example.com/v1/chat/completions','key')).toEqual(['a','b']);
  expect(mock.mock.calls[0]?.[0]).toBe('https://example.com/v1/models');
  expect(mock.mock.calls[0]?.[1].body).toBeUndefined();
});
