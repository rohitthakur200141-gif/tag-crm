// What automations can react to and do. Shared by the server (checking, running) and the browser (the rule editor).

export const TRIGGERS = [
  { type: 'lead_created', label: 'A new lead arrives', hint: 'From a website form, ad, portal or the API (not file imports).', fields: ['source'] },
  { type: 'stage_changed', label: 'A lead moves to a stage', fields: ['stage'] },
  { type: 'no_answer', label: 'A lead doesn’t answer N times', fields: ['count'] },
  { type: 'callback_missed', label: 'A callback is missed', hint: 'Nobody logged a call within this many minutes of the callback time.', fields: ['minutes'] },
  { type: 'idle', label: 'A lead is left untouched for N days', fields: ['days'] },
  { type: 'replied', label: 'A lead replies on WhatsApp' },
  { type: 'deal_won', label: 'A deal is won' },
  { type: 'deal_lost', label: 'A deal is lost' },
];

export const ACTIONS = [
  { type: 'send_message', label: 'Send a template', fields: ['templateId'] },
  { type: 'create_task', label: 'Create a task', fields: ['title', 'kind', 'dueMinutes', 'assignTo'] },
  { type: 'assign', label: 'Assign the lead to', fields: ['userId'] },
  { type: 'add_tag', label: 'Add a tag', fields: ['tag'] },
  { type: 'move_stage', label: 'Move to stage', fields: ['stage'] },
  { type: 'notify_manager', label: 'Alert owners and admins', fields: ['text'] },
  { type: 'start_sequence', label: 'Start a drip sequence', fields: ['sequenceId'] },
];

export const TASK_KINDS = [
  ['call', 'Call'], ['meeting', 'Meeting'], ['quote', 'Send quote'], ['email', 'Email'], ['whatsapp', 'WhatsApp'], ['other', 'Other'],
];

export const DUE_CHOICES = [[0, 'Right away'], [60, 'In 1 hour'], [240, 'In 4 hours'], [1440, 'Tomorrow'], [4320, 'In 3 days'], [10080, 'In a week']];

export const triggerLabel = t => TRIGGERS.find(x => x.type === t?.type)?.label ?? 'Unknown trigger';
