// Ready-made messages to start from (Templates page). Nothing is saved until an admin opens one and presses Save.
// Only placeholders that are always filled in are used (not {agent_phone}: many people haven't added one), so no message ends up with a gap in it.
export const STARTER_TEMPLATES = {
  whatsapp: [
    { name: 'Welcome a new enquiry', body: 'Hi {first_name}, thank you for contacting {company}. I’m {agent} and I’ll call you shortly. If a certain time suits you better, just reply here.' },
    { name: 'Tried to call you', body: 'Hi {first_name}, this is {agent} from {company}. I tried calling you just now. When is a good time to talk?' },
    { name: 'Details after the call', body: 'Hi {first_name}, good speaking with you. Here are the details we discussed. If you have any questions, just reply here.\n\n{agent}, {company}' },
    { name: 'Meeting or visit reminder', body: 'Hi {first_name}, a quick reminder about our meeting. Please reply YES to confirm, or tell me a time that suits you better.\n\n{agent}, {company}' },
    { name: 'Gentle follow-up', body: 'Hi {first_name}, did you get a chance to look at the details? I’m happy to answer any questions.\n\n{agent}, {company}' },
    { name: 'Still interested?', body: 'Hi {first_name}, we haven’t spoken in a while. Are you still looking? Reply YES and I’ll share the latest options, or STOP if you don’t want more messages.\n\n{agent}, {company}' },
    { name: 'Thank you, new customer', body: 'Hi {first_name}, thank you for choosing {company}. If you need anything at all, message me here.\n\n{agent}' },
  ],
  email: [
    { name: 'Welcome a new enquiry', subject: 'Thank you for contacting {company}', body: 'Hi {first_name},\n\nThank you for your enquiry. I’m {agent}, and I’ll be helping you.\n\nI’ll call you shortly to understand what you need. If a certain time suits you better, just reply to this email.\n\nRegards,\n{agent}\n{company}' },
    { name: 'Quotation follow-up', subject: 'Any questions about your quotation, {first_name}?', body: 'Hi {first_name},\n\nI wanted to check whether you had a chance to look at the quotation I shared.\n\nIf anything is unclear, or you’d like a change, reply here and I’ll sort it out.\n\nRegards,\n{agent}\n{company}' },
    { name: 'Thank you after a meeting', subject: 'Good meeting you, {first_name}', body: 'Hi {first_name},\n\nThank you for your time. As a next step, I’ll send the details we discussed.\n\nIf you think of any questions before then, just reply to this email.\n\nRegards,\n{agent}\n{company}' },
  ],
  sms: [
    { name: 'Tried to call you', body: 'Hi {first_name}, {agent} from {company} tried to call you and will try again soon.' },
    { name: 'Meeting reminder', body: 'Hi {first_name}, a reminder of your meeting with {company}. To change the time, please call us. {agent}' },
  ],
};
