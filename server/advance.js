// Shared by the voice parser and the phone after a slip changes direction or customer.
const money = paise => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function advanceIssue({ type, customer, amount }) {
  if (type !== 'collection' || !['matched', 'new'].includes(customer?.status)) return null;
  const due = Math.max(0, customer.balance_paise ?? 0);
  const paid = Math.round(amount * 100);
  if (!(paid > due)) return null;
  const extra = money(paid - due);
  const name = customer.name;
  return {
    field: 'amount', code: 'collection_exceeds', blocking: true, options: [amount],
    key: JSON.stringify([customer.id || name, paid, due]),
    message: {
      hi: name + ' का बाकी ' + money(due) + ' है। ' + money(paid) + ' में से ' + extra + ' एडवांस लिखें?',
      hinglish: name + ' ka baaki ' + money(due) + ' hai. ' + money(paid) + ' mein se ' + extra + ' advance likhein?',
      en: name + ' owes ' + money(due) + '. Record ' + extra + ' of the ' + money(paid) + ' as an advance?',
      ta: name + ' பாக்கி ' + money(due) + '. ' + money(paid) + ' இல் ' + extra + ' முன்பணமாகப் பதியவா?',
    },
  };
}

// A confirmation applies only to the displayed customer, amount and outstanding debt.
export function reviewAdvance(p) {
  p.issues = p.issues.filter(i => i.code !== 'collection_exceeds');
  if (p.issues.some(i => i.blocking && ['customer', 'type', 'amount'].includes(i.field))) return;
  const issue = advanceIssue(p);
  if (issue && issue.key !== p.confirmedAdvance) p.issues.push(issue);
}
