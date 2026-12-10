import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { generateBossReply, type ChatTurn } from '@/lib/boss-ai';

export async function POST(request: Request) {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      message?: string;
      history?: ChatTurn[];
    };

    const message = String(body.message ?? '').trim();
    if (!message) {
      return NextResponse.json({ error: 'Please enter a question for BOSS.' }, { status: 400 });
    }
    if (message.length > 1000) {
      return NextResponse.json(
        { error: 'Message is too long (maximum 1,000 characters).' },
        { status: 400 }
      );
    }

    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const supabase = await createClient();
    const reply = await generateBossReply(supabase, profile, message, history);

    return NextResponse.json({
      reply,
      role: profile.role_name,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Database or AI service error: ${err.message}`
            : 'Unable to process your request right now.',
      },
      { status: 500 }
    );
  }
}
