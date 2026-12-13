import { advanceIssue } from '../../../server/advance.js';
import { useState } from 'react';
import { ConfirmSheet } from './controls.jsx';

export function useAdvanceCheck(app) {
  const [prompt, setPrompt] = useState(null);
  function check(body) {
    if (body.type !== 'collection') return true;
    const name = body.new_customer_name?.trim();
    const match = app.data.customers.find(c => body.customer_id
      ? c.id === body.customer_id : c.name.toLowerCase() === name?.toLowerCase());
    const customer = match ? { ...match, status: 'matched' } : { name, status: 'new' };
    const issue = advanceIssue({ ...body, customer });
    if (!issue) return true;
    return new Promise(resolve => setPrompt({ text: app.L(issue.message), yes: app.t('save'), advance: true, res: ok => { if (ok) body.confirmedAdvance = issue.key; resolve(ok); } }));
  }
  return [check, prompt && <ConfirmSheet app={app} payload={prompt} close={() => setPrompt(null)} />];
}
