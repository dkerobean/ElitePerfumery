import { Card, Screen } from '../ui';

const STEPS = [
  {
    title: '1. A new order comes in',
    text: 'You get a WhatsApp message from the customer, and the order appears under Orders → New. If texts are switched on, you also get an SMS.',
  },
  {
    title: '2. Confirm it',
    text: 'Open the order, check the WhatsApp chat, and tap Confirm order. For places outside your fixed areas, type in the delivery fee you agreed first.',
  },
  {
    title: '3. Send it out',
    text: 'Under To send out, choose a rider and tap Send out. The customer gets a text with the rider’s name.',
  },
  {
    title: '4. Delivered',
    text: 'The rider taps Delivered on their phone and enters the cash collected. You can also mark it delivered yourself.',
  },
];

const TIPS = [
  { q: 'I made a mistake on an order', a: 'Open the order and use the Undo button at the bottom. Nothing is lost.' },
  { q: 'Someone didn’t send their order', a: 'Look under Orders → Not sent. These people filled in the form but never pressed send. Call or WhatsApp them.' },
  { q: 'New stock arrived', a: 'Products → tap the product → New stock arrived. Customers waiting for it get a text automatically.' },
  { q: 'Add a new perfume', a: 'Products → Add. Fill in the name and price, tap Add product, then add a photo.' },
  { q: 'Change a price', a: 'Products → tap the product → change the price → Save changes. The website updates within a minute.' },
  { q: 'Hide something from the website', a: 'Open the product and switch off “Show on the website”. It isn’t deleted, and you can switch it back on.' },
  { q: 'A rider is leaving', a: 'More → Staff & riders → tap their name → Switch off their sign-in.' },
  { q: 'Add the dashboard to my phone', a: 'Open this page in Chrome or Safari, tap Share or the ⋮ menu, then “Add to Home screen”. It opens like an app.' },
];

export function Help() {
  return (
    <Screen title="How to use this" backTo="more">
      <h2 className="section-title">Every order, step by step</h2>
      {STEPS.map((s) => (
        <Card key={s.title} title={s.title}>
          <p>{s.text}</p>
        </Card>
      ))}
      <h2 className="section-title">Common questions</h2>
      <div className="faq">
        {TIPS.map((t) => (
          <details key={t.q}>
            <summary>{t.q}</summary>
            <p>{t.a}</p>
          </details>
        ))}
      </div>
    </Screen>
  );
}
