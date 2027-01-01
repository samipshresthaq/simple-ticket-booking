#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9bc835a041d23b0639104cdeb7f82db8057b4086890a94ce123ce68e8f8ded51/contract';
import endContract from '../../snapshots/9bc835a041d23b0639104cdeb7f82db8057b4086890a94ce123ce68e8f8ded51/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'active_booking_tickets',
        columns: [
          col('booking_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reserved_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('ticket_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['ticket_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'bookings',
        columns: [
          col('buyer_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cancelled_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('currency', 'text', {
            notNull: true,
            default: lit('USD'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('event_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('idempotency_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('payment_status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('ticket_ids', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('tier_counts', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('total_usd', 'numeric(10,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 10, scale: 2 },
            },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'bookings_payment_status_check_2fefd664',
            sql`"payment_status" IN ('success', 'pending', 'failed')`,
          ),
          checkExpression(
            'bookings_status_check_6b600d5a',
            sql`"status" IN ('confirmed', 'inProgress', 'cancelled')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'tickets',
        columns: [
          col('event_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('price', 'numeric(10,2)', {
            notNull: true,
            codecRef: {
              codecId: 'pg/numeric-bignumber@1',
              typeParams: { precision: 10, scale: 2 },
            },
          }),
          col('seat_number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('available'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('tier', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('valid_until', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'tickets_status_check_d6dbc221',
            sql`"status" IN ('available', 'reserved', 'booked')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'bookings',
        constraint: 'bookings_idempotency_key_key',
        columns: ['idempotency_key'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'active_booking_tickets',
        index: 'active_booking_tickets_booking_id_idx_aeea169b',
        columns: ['booking_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'tickets',
        index: 'idx_tickets_tier_status_0e10bec2',
        columns: ['tier', 'status', 'id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'active_booking_tickets',
        foreignKey: {
          name: 'active_booking_tickets_booking_id_fkey',
          columns: ['booking_id'],
          references: { schema: 'public', table: 'bookings', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'active_booking_tickets',
        foreignKey: {
          name: 'active_booking_tickets_ticket_id_fkey',
          columns: ['ticket_id'],
          references: { schema: 'public', table: 'tickets', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
