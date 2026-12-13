import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const posts = sqliteTable(
  'presets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    owner: text('owner').notNull(),
    fingerprint: text('fingerprint').notNull(),
    payload: text('payload').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [uniqueIndex('preset_content').on(t.fingerprint), index('preset_recency').on(t.created)],
);
export const activity = sqliteTable(
  'activity',
  {
    op: text('op').primaryKey(),
    owner: text('owner').notNull(),
    action: text('action').notNull(),
    created: integer('created').notNull(),
  },
  (t) => [index('actions_by_owner').on(t.owner, t.created), index('actions_recent').on(t.created)],
);
export const reactions = sqliteTable(
  'reactions',
  {
    post: integer('post')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    owner: text('owner').notNull(),
    action: text('action').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.post, t.owner, t.action] }),
    index('reactions_by_action').on(t.post, t.action),
  ],
);

// Only the site-scoped digest and the public name live here. Never store the
// identity provider's email, full name or authentication credentials.
export const members = sqliteTable('members', {
  owner: text('owner').primaryKey(),
  handle: text('handle').notNull(),
  folded: text('folded').notNull().unique(),
  created: integer('created').notNull(),
  revision: integer('revision').notNull().default(0),
  updated: integer('updated'),
  quantity: integer('quantity'),
  workspace: text('workspace'),
});
export const links = sqliteTable('member_links', {
  code: text('code').primaryKey(),
  owner: text('owner').notNull().references(() => members.owner, {onDelete:'cascade'}),
  expires: integer('expires').notNull(),
}, t => [index('links_by_owner').on(t.owner), index('links_expire').on(t.expires)]);
export const linkUse = sqliteTable('member_requests', {
  operation: text('operation').primaryKey(),
  created: integer('created').notNull(),
}, t => [index('request_age').on(t.created)]);

// Account authentication uses a public verification key. The client encrypts
// its private keys and backups. No password, raw proof or login name is stored.
export const vaults = sqliteTable('vaults', {
  owner: text('owner').primaryKey().references(() => members.owner, {onDelete:'cascade'}),
  login: text('login').notNull().unique(),
  key: text('key').notNull().unique(),
  salt: text('salt').notNull(),
  verifier: text('verifier').notNull(),
  box: text('box').notNull(),
});
export const accountLimits = sqliteTable('account_limits', {
  id: text('id').primaryKey(),
  hits: integer('hits').notNull(),
  until: integer('until').notNull(),
}, t => [index('account_limits_until').on(t.until)]);
// Random per-installation salt for indistinguishable unknown-user challenges.
export const accountMetadata = sqliteTable('account_metadata', {
  id: text('id').primaryKey(), seed: text('seed').notNull(),
});

// Moderation never reads private account vaults or encrypted workspaces.
export const communityBans = sqliteTable('community_bans', {
  owner: text('owner').primaryKey(), active: integer('active').notNull().default(1),
  reason: text('reason').notNull(), actor: text('actor').notNull(), updated: integer('updated').notNull(),
});
export const presetModeration = sqliteTable('preset_moderation', {
  post: integer('post').primaryKey().references(() => posts.id, {onDelete:'cascade'}),
  removed: integer('removed').notNull().default(1), reason: text('reason').notNull(),
  actor: text('actor').notNull(), updated: integer('updated').notNull(),
});
export const moderationAudit = sqliteTable('moderation_audit', {
  id: text('id').primaryKey(), actor: text('actor').notNull(), action: text('action').notNull(),
  target: text('target').notNull(), reason: text('reason').notNull(), created: integer('created').notNull(),
}, t => [index('moderation_audit_created').on(t.created)]);
export const supportTickets = sqliteTable('support_tickets', {
  id: text('id').primaryKey(), fingerprint: text('fingerprint').notNull(),
  category: text('category').notNull(), subject: text('subject').notNull(), message: text('message').notNull(),
  replyEmail: text('reply_email').notNull().default(''), diagnostics: text('diagnostics'),
  created: integer('created').notNull(), updated: integer('updated').notNull(),
  status: text('status').notNull().default('open'), delivery: text('delivery').notNull().default('queued'),
}, t => [index('support_tickets_created').on(t.created), index('support_tickets_status').on(t.status,t.created)]);
