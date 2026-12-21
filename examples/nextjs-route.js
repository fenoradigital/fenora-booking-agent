/**
 * Example: use the agent inside a Next.js App Router API route.
 * Copy to app/api/chat/route.js in your Next.js project and
 * `npm install fenora-booking-agent` (or vendor the src/ folder).
 *
 * The agent brings its own calendar availability + booking sheet;
 * pass a store to persist bookings (file CSV by default in the server,
 * in-memory here — swap in FileSheetStore or your database in production).
 */
import { createAgent } from 'fenora-booking-agent';
import { FileSheetStore } from 'fenora-booking-agent/store';

const store = await new FileSheetStore({
  dataPath: 'data/bookings.json',
  sheetPath: 'data/bookings.csv',
}).init();

const agent = createAgent({
  businessName: 'Your Business',
  businessType: 'consultancy',
  timezone: 'Europe/London',
  whatsappNumber: '15551234567', // digits only, with country code
  bookingUrl: 'https://example.com/book',
  services: [
    {
      id: 'consult', name: 'Free consultation', price: 'free',
      durationMinutes: 15, bufferMinutes: 5, keywords: ['consult', 'call'],
    },
  ],
  staff: [],
}, { store });

// Demo-grade in-memory sessions. In production, store sessions in Redis /
// your database keyed by sessionId, and add your own rate limiting.
const sessions = new Map();

export async function POST(req) {
  const { sessionId, message, currentPageUrl } = await req.json();
  const id = sessionId && sessions.has(sessionId) ? sessionId : crypto.randomUUID();
  if (!sessions.has(id)) sessions.set(id, agent.newSession());

  const result = await agent.handle(sessions.get(id), message, { currentPageUrl });

  return Response.json({
    sessionId: id,
    reply: result.reply,
    done: result.done,
    slots: result.slots || null,
    quickReplies: result.quickReplies || null,
    whatsapp: result.whatsapp,
    booking: result.booking || null,
    greeting: agent.greeting(),
    businessName: agent.config.businessName,
  });
}
