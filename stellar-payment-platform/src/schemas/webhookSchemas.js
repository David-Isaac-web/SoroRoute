'use strict';

const { z } = require('zod');
const { clampedInt } = require('./common');

const WEBHOOK_EVENT_TYPES = [
  '*',
  'payment.received',
  'user.registered',
  'user.unregistered',
  'webhook.delivery_failed',
];

const webhookBodySchema = z
  .object({
    url: z
      .string({ error: 'url is required' })
      .trim()
      .min(1, 'url is required')
      .max(2048, 'url must be 2048 characters or less')
      .url('url must be a valid HTTPS URL')
      .refine((value) => {
        try {
          return new URL(value).protocol === 'https:';
        } catch {
          return false;
        }
      }, 'url must use HTTPS'),
    events: z
      .array(z.enum(WEBHOOK_EVENT_TYPES, 'events contains an unsupported event type'))
      .optional()
      .default(['*']),
  })
  .loose();

const webhookQuerySchema = z
  .object({
    page: clampedInt(1, 1, Number.MAX_SAFE_INTEGER),
    limit: clampedInt(20, 1, 100),
  })
  .loose();

module.exports = { webhookBodySchema, webhookQuerySchema, WEBHOOK_EVENT_TYPES };
