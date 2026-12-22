// Starting drafts for the Delivery and returns and Privacy pages. Sophie completes the parts in
// [square brackets] and checks the rest in the Studio; nothing here appears until she publishes.

export type DraftBlock = {
  _type: 'block';
  _key: string;
  style: string;
  markDefs: [];
  listItem?: 'bullet';
  level?: number;
  children: { _type: 'span'; _key: string; text: string; marks: string[] }[];
};

/** "# " heading, "- " bullet, anything else a paragraph. */
const blocks = (text: string): DraftBlock[] =>
  text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line, i) => {
      const heading = line.startsWith('# ');
      const bullet = line.startsWith('- ');
      return {
        _type: 'block',
        _key: `b${i}`,
        style: heading ? 'h2' : 'normal',
        markDefs: [],
        ...(bullet ? { listItem: 'bullet' as const, level: 1 } : {}),
        children: [{ _type: 'span', _key: `s${i}`, text: heading || bullet ? line.slice(2) : line, marks: [] }],
      };
    });

export const DELIVERY_DRAFT = blocks(`
# Delivery
I post to addresses in the UK. Postage is worked out in your basket, before you pay.
I aim to post orders within [how many] working days, and they’ll always arrive within 30 days of you ordering. You’ll get an email when yours is in the post.
# Changing your mind
You can cancel your order for any reason, from the moment you order until 14 days after it arrives. Just tell me by email. You can use your own words, or the form at the bottom of this page.
Please send everything back within 14 days of telling me. [Say who pays to send it back: you, or the buyer.] Pack it well, and keep proof of postage.
I’ll refund what you paid, including standard postage, within 14 days of getting it back, or of you showing me that you’ve sent it. The money goes back to the card you paid with. I may take something off if it’s been damaged or used.
Things made or personalised especially for you can’t be cancelled once I’ve started on them.
# If something’s wrong
If anything arrives damaged, faulty or isn’t what you ordered, email me with a photo as soon as you can, and I’ll put it right at no cost to you. Nothing on this page affects your legal rights.
# Contact
[Your name or business name]
[Your address, and the address for returns if it’s different]
[Your email address]
# Cancellation form
You don’t have to use this, but you can copy it into an email if it helps.
To Sophie Bristow: I’d like to cancel my order for the following:
- Order number:
- What I ordered:
- Ordered on / received on:
- My name:
- My address:
- Date:
`);

export const PRIVACY_DRAFT = blocks(`
This page explains what I do with your details when you use this website. I’m [your name or business name], and you can reach me at [your email address].
# If you send me a message
I get your name, email address, what you write, and any designs you’ve picked. I use them to reply to you and to plan any work together. I do this because it’s needed to answer you, and I have a legitimate interest in running my business.
# If you buy something
I get your name, email address, phone number, delivery address and what you ordered. I need these to post your order, tell you about it, and handle any returns. You pay on Stripe’s website, so I never see or keep your card details.
# Who else handles your details
I don’t sell your details or use them for adverts. These companies handle them so that the website works:
- Stripe takes payments
- Resend sends the website’s emails
- Sanity stores orders
- Cloudflare runs the website
- [Your email provider, for example Google] holds my emails
- Royal Mail or a courier delivers your order
Some of them store information outside the UK, with legal protections in place.
# How long I keep it
I keep messages for [how long, for example 2 years]. I keep order records for [how long, for example 6 years], because I need them for tax.
# Cookies
The website doesn’t use advertising or tracking cookies. It remembers your basket and unsent message in your own browser so you don’t lose them. Stripe uses its own cookies on its payment page.
# Your rights
You can ask me for a copy of your details, or ask me to correct or delete them. Email me and I’ll reply within a month. If you’re not happy with how I’ve handled your details, you can complain to the Information Commissioner’s Office at ico.org.uk.
Last updated: [date]
`);
