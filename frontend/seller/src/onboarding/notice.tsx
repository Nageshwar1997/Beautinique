import type { ReactNode } from 'react';

// The short notice before any detail or document of a business is taken (D-255, D-552 rule 7), here
// and on the Data notice page. A change of its text is a new `SELLER_NOTICE_VERSION`, in the same
// change: the consent names the version that was read.

/** The parts of the notice: what, why, who, how long, and what customers see. */
export const BUSINESS_NOTICE: readonly { title: string; body: ReactNode }[] = [
  {
    title: 'What we take',
    body: 'The name, address and numbers of your business; a copy of its PAN card; a GSTIN and its certificate for each state you sell from; proof that you may sell your brand; and the name, email and phone of the people your customers reach. Never an Aadhaar, and never your PAN number typed in.',
  },
  {
    title: 'Why',
    body: 'To check that the business is real and may sell the brand, and to show customers who sells to them, as the law asks.',
  },
  {
    title: 'Who sees it',
    body: 'You, and the staff of Seller Ops who check applications. Every time they open a document, it is in our audit trail. The owner of Beautinique can read what you fill in, and sees which documents are there without opening them.',
  },
  {
    title: 'For how long',
    body: 'An application that you do not touch for 90 days is deleted with its documents, and Home shows the day. After a rejection the documents stay 30 days, unless you send it again. A document that you remove or replace is deleted at once. Once you sell here, they stay for as long as you do, and after that only for as long as a law asks for them.',
  },
  {
    title: 'What customers see',
    body: 'With every product: the name and address of the business, customer care and the grievance officer. Never a document.',
  },
];

export function BusinessNotice() {
  return (
    <dl className="flex flex-col gap-3">
      {BUSINESS_NOTICE.map(({ title, body }) => (
        <div
          key={title}
          className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0"
        >
          <dt className="font-medium text-foreground">{title}</dt>
          <dd className="text-foreground-muted">{body}</dd>
        </div>
      ))}
    </dl>
  );
}
