import type { PolicyText } from '../policies.ts';

/**
 * The seller agreement, v1.0.0 (docs/COMPLIANCE.md §14.3, its 26 clauses in their order; D-150,
 * D-552 rule 6). A version is never edited once it is on live: a change is a new file beside this
 * one, and a test holds each to its text.
 */
export const SELLER_AGREEMENT_V1_0_0: PolicyText = {
  version: 'v1.0.0',
  title: 'Seller agreement',
  dummy: true,
  sections: [
    {
      title: '1. Who agrees',
      paragraphs: [
        'This is an agreement between Beautinique Pvt Ltd [CIN: DUMMY] [GSTIN: DUMMY] ("Beautinique", "we") and the business that the seller account is for ("you").',
        'It is made online. You agree by ticking the box beside it and choosing Agree. We keep which version you agreed to, and when.',
      ],
    },
    {
      title: '2. Who can sell',
      paragraphs: [
        'You sell only a brand that you own, or that its owner has authorised you in writing to distribute.',
        'A brand has one seller on Beautinique. If the owner of a brand asks to sell it themselves, the owner comes first: we tell its distributor before anything changes, and the stock is sold or goes back to them.',
      ],
    },
    {
      title: '3. Your documents',
      paragraphs: [
        'You give us your PAN, a GST registration in each state where your stock is kept with our warehouse as an additional place of business, proof of your right to the brand, and the name and contact of your grievance officer.',
        'You also give your plastic EPR number, or declare that you are a micro or small enterprise. A kind of product may need more: a cosmetics licence, an import registration, or an e-waste EPR number for an electrical appliance.',
        'You keep all of it right and in force, and tell us at once when it changes. We never ask for a copy of an Aadhaar.',
      ],
    },
    {
      title: '4. A marketplace that treats sellers alike',
      paragraphs: [
        'You sell to the customer. Beautinique is the marketplace that brings you together, and keeps, packs and delivers your goods as a service to you.',
        'The same rules and fees are for every seller, our own brand Unibelle too, which sells through a seller account of its own. What decides the order of search results is published.',
      ],
    },
    {
      title: '5. Your listings',
      paragraphs: [
        'What a listing says is yours and is right. You have proof of every claim before you make it, and you show it to us when we ask.',
        'We check a listing before it goes live, and again when a risky part of it changes. We may refuse or take down a listing with our reason. We do not rewrite what you wrote.',
        'No listing says that a product cures, treats or prevents a disease.',
      ],
    },
    {
      title: '6. Your prices',
      paragraphs: [
        'You set the price of your goods. It is above zero, and never above the MRP printed on the pack, with all taxes.',
        'We keep the history of every price, and ask you to confirm a large change. We never change your price. A discount that we give is shown as ours and is paid by us.',
      ],
    },
    {
      title: '7. Our fulfilment service',
      paragraphs: [
        'You tell us before you send stock, with its batches and quantities, and label it as the Seller app says. We count and check it when it comes.',
        'We store it with care, send the batch that expires first, and set aside what is damaged or in doubt. You can ask for stock back at your cost.',
      ],
    },
    {
      title: '8. Whose the goods are',
      paragraphs: [
        'The goods are yours until a customer buys them. We hold them for you.',
        'From when we accept them until they reach the customer, or come back to you, we answer for goods that are lost, stolen or damaged in our hands. We credit you what the sale would have earned you: the price of that day or the lowest of the 30 days before, whichever is less, after our fees.',
      ],
    },
    {
      title: '9. Expiry and stock that does not sell',
      paragraphs: [
        'We take in only goods with enough life left, and stop selling a batch before its last day comes near. We tell you before we stop and when we do.',
        'You then choose: take the batch back at your cost, or have it destroyed for a fee. If you do not answer in the time that we give, it is destroyed. Only an authorised handler destroys goods, and you get the record.',
      ],
    },
    {
      title: '10. Our fees',
      paragraphs: [
        'We charge a commission on the price without GST, a fulfilment fee for each unit sold, a storage fee for stock that stays long, a fee to destroy stock, and the real cost of sending stock back. The Seller app shows the rates of now.',
        'GST is added to our fees. You get one tax invoice for the fees of each payout cycle. We tell you before a rate goes up, and a higher rate is never for a sale already made.',
      ],
    },
    {
      title: '11. Collecting and paying your money',
      paragraphs: [
        'You appoint us as your limited agent to collect what customers pay for your goods. What a customer pays us, they have paid you.',
        'We keep sellers’ money apart from our own, and pay you only from there. A sale can be paid out when its time for returns is over and no return of it is open. Payouts are weekly, with a statement of every line; a very small amount waits for the next one.',
      ],
    },
    {
      title: '12. Set-off and what you owe',
      paragraphs: [
        'We take our fees, refunds and other amounts that you owe under this agreement from what we would pay you. Every deduction is a line in your statement, and you can object to it.',
        'If you still owe us, we tell you and send a way to pay. If it stays unpaid after a notice, we may stop new stock and your listings, and in the end close the account.',
      ],
    },
    {
      title: '13. Tax',
      paragraphs: [
        'The GST on your sales is yours to pay. We make the tax invoice to the customer in your name, with the HSN code and rate that you choose; you answer for both. We may make an e-way bill for you.',
        'We deduct and deposit the TCS under GST and the TDS under income tax that the law asks of a marketplace, on the full amount before any set-off, and give you the statements and certificates. You report your sales through us in your own GST returns.',
      ],
    },
    {
      title: '14. Returns and who pays for them',
      paragraphs: [
        'We decide returns by our published policy. When the fault is in the goods or in what you sent or said, the refund and the cost of the return are yours. When it is ours, in picking, packing or delivery, they are ours.',
        'If a return comes after you were paid for the sale, its amount is owed to us as in clause 12.',
      ],
    },
    {
      title: '15. Chargebacks',
      paragraphs: [
        'When a customer’s bank takes a payment back, the loss falls on the side whose act or fault caused it. You give us what we need to answer the bank.',
      ],
    },
    {
      title: '16. Answering for the product',
      paragraphs: [
        'You answer for your products as their maker or seller: for a defect, for harm, and for what an authority asks. You pay for a recall and what follows from it.',
        'You make good our loss from a claim about your products, your content or your breach of the law. We make good your loss only from our own negligence and from what happens to goods in our hands.',
      ],
    },
    {
      title: '17. Recalls and reactions',
      paragraphs: [
        'You tell us at once when a product may be unsafe. We may stop its sale the same hour, tell its customers and take it back, at your cost.',
        'We tell you when customers report a reaction to your product, without who they are. We may refund such an order as goodwill within the limit that we publish.',
      ],
    },
    {
      title: '18. What the law asks of your goods',
      paragraphs: [
        'Your cosmetics are made or imported under a licence that is in force, and their packs carry everything that the law asks for: the generic name, the net quantity, the MRP, the maker or importer, the batch, the dates and the country of origin.',
        'You do not send a drug, an Ayurvedic medicine, or a cosmetic with an ingredient that is banned.',
      ],
    },
    {
      title: '19. Genuine goods and your rights in them',
      paragraphs: [
        'Every unit is genuine and was got lawfully. For imported goods you give a guarantee of authenticity, which the product page shows.',
        'You have the right to use every name, mark, picture and text that you give us, and you let us use them to sell and promote your products on Beautinique. We remove counterfeit goods, and may close the account that sent them.',
      ],
    },
    {
      title: '20. Customers’ data',
      paragraphs: [
        'You get only what an order needs. We deliver, so you do not get a customer’s name, phone, email or address, except what an invoice must have by law.',
        'You do not contact a customer directly, keep a list of customers, or try to find out who one is. You protect any personal data that you do hold, as the law on data protection asks.',
      ],
    },
    {
      title: '21. Reviews',
      paragraphs: [
        'You, your staff and anyone you pay do not write reviews of your products or of another seller’s. You may answer each review once, in public and by our content rules, without an offer or a contact in it. You may report a review; we decide.',
      ],
    },
    {
      title: '22. Your grievance officer',
      paragraphs: [
        'Your name, address, customer care contact and grievance officer are shown on your product pages. Your officer answers a complaint in the time that the law gives.',
        'A customer may also bring any complaint to us, and you help us answer it.',
      ],
    },
    {
      title: '23. Pausing and ending',
      paragraphs: [
        'We may refuse, pause or close an account for false documents, unsafe or counterfeit goods, a breach of this agreement or an unpaid amount. We give our reason, and a notice first unless customers would be at risk.',
        'You can appeal. Someone who did not take the decision decides the appeal. You may leave when you like: your open orders are finished, your stock goes back at your cost, and what is due to either side is paid.',
      ],
    },
    {
      title: '24. When we disagree',
      paragraphs: [
        'Open a dispute in the Seller app in the time that it shows, with your proof. A senior who had no part in the first decision looks at it again, and the amount is on hold until they decide.',
        'If that does not settle it, we first try mediation, and then one arbitrator decides. The seat is [CITY: DUMMY].',
      ],
    },
    {
      title: '25. The limit of what we owe',
      paragraphs: [
        'What we owe you in all, for everything that arises in a year, is at most the fees that you paid us in the 12 months before.',
        'This limit is not for goods lost or damaged in our hands (clause 8), for fraud, or for what the law does not let us limit. Nothing here limits a customer’s rights.',
      ],
    },
    {
      title: '26. Changes, time and notices',
      paragraphs: [
        'This agreement stands until either of us ends it. We tell you before we change it, and you read and agree to the new version.',
        'Our notices come by email and in the Seller app. Keep the email of your account working.',
      ],
    },
  ],
  undertaking: [
    'What I give Beautinique about my business and my products is true, and I will keep it true.',
    'My goods are genuine, got lawfully, and made or imported under the licences that they need.',
    'I have the right to use the brand, and every photo and text that I give.',
  ],
};
