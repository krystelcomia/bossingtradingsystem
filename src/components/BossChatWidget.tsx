'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  HardHat,
  Send,
  X,
  RotateCcw,
  Trash2,
  Copy,
  Check,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import type { UserProfile } from '@/lib/types';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

const ROLE_PROMPTS: Record<string, Array<{ category: string; question: string }>> = {
  admin: [
    { category: 'Inventory', question: 'How many active inventory items do we have?' },
    { category: 'Inventory', question: 'Which items are currently low in stock?' },
    { category: 'Inventory', question: 'Show me the out-of-stock items.' },
    { category: 'Transactions', question: "Summarize today's Parts In transactions." },
    { category: 'Transactions', question: 'How many units were issued this month?' },
    { category: 'Purchasing', question: 'What purchase orders are still pending?' },
    { category: 'Fleet', question: 'Which equipment is currently under maintenance?' },
    { category: 'Reports', question: 'Give me a monthly inventory summary.' },
    { category: 'Audit', question: 'Summarize the recent system activities.' },
  ],
  staff: [
    { category: 'Inventory', question: 'How many active inventory items do we have?' },
    { category: 'Inventory', question: 'Which items are currently low in stock?' },
    { category: 'Inventory', question: 'Show me the out-of-stock items.' },
    { category: 'Transactions', question: "Summarize today's Parts In transactions." },
    { category: 'Transactions', question: 'Show the recent Parts Out records.' },
    { category: 'Transactions', question: 'How many units were issued this month?' },
    { category: 'Purchasing', question: 'What purchase orders are still pending?' },
    { category: 'Fleet', question: 'How many trucks are registered?' },
    { category: 'Activity', question: 'Summarize my recent activity history.' },
  ],
  viewer: [
    { category: 'Inventory', question: 'How many active inventory items do we have?' },
    { category: 'Inventory', question: 'Which items are currently low in stock?' },
    { category: 'Inventory', question: 'Show me the out-of-stock items.' },
    { category: 'Purchasing', question: 'What purchase orders are still pending?' },
    { category: 'Fleet', question: 'How many trucks are registered?' },
    { category: 'Fleet', question: 'Show the available rental records.' },
    { category: 'Reports', question: 'Summarize our current inventory status.' },
    { category: 'Reports', question: 'Give me a monthly inventory summary.' },
  ],
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  staff: 'Inventory Staff',
  viewer: 'Viewer',
};

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-black/40 px-1 py-0.5 font-mono text-[11px] text-orange-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedReply({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();

    // Markdown Table detection
    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parseRow = (r: string) =>
        r
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
      const headers = parseRow(tableLines[0]);
      const dataRows = tableLines.slice(2).map(parseRow);

      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-white/10 bg-black/30">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-white/10 bg-white/[0.06] text-[10px] font-semibold uppercase text-orange-300">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {dataRows.map((r, ri) => (
                <tr key={ri} className="hover:bg-white/[0.03]">
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-slate-200">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h-${i}`} className="mb-1.5 mt-1 text-xs font-bold uppercase tracking-wider text-orange-400">
          {line.slice(4)}
        </h4>
      );
    } else if (line.startsWith('- ') || line.startsWith('  - ')) {
      blocks.push(
        <div key={`li-${i}`} className={`flex items-start gap-1.5 text-xs leading-relaxed text-slate-200 ${line.startsWith('  - ') ? 'pl-3' : ''}`}>
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-orange-400" />
          <span>{renderInline(line.replace(/^\s*-\s+/, ''))}</span>
        </div>
      );
    } else if (/^\d+\.\s+/.test(line)) {
      const num = line.match(/^(\d+)\./)?.[1];
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-200">
          <span className="font-semibold text-orange-400">{num}.</span>
          <span>{renderInline(line.replace(/^\d+\.\s+/, ''))}</span>
        </div>
      );
    } else if (line.trim() === '') {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
    } else {
      blocks.push(
        <p key={`p-${i}`} className="text-xs leading-relaxed text-slate-200">
          {renderInline(line)}
        </p>
      );
    }
    i++;
  }

  return <div className="space-y-0.5">{blocks}</div>;
}

export function BossChatWidget({ profile }: { profile: UserProfile }) {
  const storageKey = `boss_ai_chat_${profile.id}`;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mascotPos, setMascotPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const mascotRef = useRef<HTMLButtonElement>(null);
  const didDragRef = useRef(false);

  const welcomeMessage = useMemo<Message>(
    () => ({
      id: 'welcome',
      role: 'assistant',
      content: `### Hello, ${profile.full_name}!\nI am **BOSS**, your BOSS TRADING AI Assistant.\nYou are signed in as **${ROLE_LABELS[profile.role_name] ?? profile.role_name}**. Ask me anything about authorized inventory, transactions, purchase orders, fleet, or reports—all answers come directly from live system records.`,
      timestamp: new Date().toISOString(),
    }),
    [profile.full_name, profile.role_name]
  );

  const [messages, setMessages] = useState<Message[]>([welcomeMessage]);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Restore conversation context across page navigation
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Message[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage write errors
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  const prompts = ROLE_PROMPTS[profile.role_name] ?? ROLE_PROMPTS.viewer;

  const sendMessage = async (text?: string) => {
    const query = (text ?? input).trim();
    if (!query || loading) return;

    setError(null);
    if (!text) setInput('');

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await fetch('/api/boss/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'BOSS could not complete this request.');
      }

      const aiMsg: Message = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: json.reply,
        timestamp: json.timestamp ?? new Date().toISOString(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection error.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([welcomeMessage]);
    setError(null);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  useEffect(() => {
    const handleResize = () => {
      setMascotPos((prev) => {
        if (!prev || !mascotRef.current) return prev;
        const rect = mascotRef.current.getBoundingClientRect();
        const maxX = Math.max(8, window.innerWidth - rect.width - 8);
        const maxY = Math.max(8, window.innerHeight - rect.height - 8);
        return {
          x: Math.min(Math.max(8, prev.x), maxX),
          y: Math.min(Math.max(8, prev.y), maxY),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleMascotPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const btn = mascotRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = rect.left;
    const originY = rect.top;
    didDragRef.current = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!didDragRef.current && Math.hypot(dx, dy) > 5) {
        didDragRef.current = true;
        setIsDragging(true);
      }
      if (didDragRef.current) {
        const maxX = Math.max(8, window.innerWidth - rect.width - 8);
        const maxY = Math.max(8, window.innerHeight - rect.height - 8);
        setMascotPos({
          x: Math.min(Math.max(8, originX + dx), maxX),
          y: Math.min(Math.max(8, originY + dy), maxY),
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsDragging(false);
      if (!didDragRef.current) {
        setOpen(true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  const labelOnRight = mascotPos !== null && mascotPos.x < 220;

  return (
    <>
      <style jsx>{`
        @keyframes bossMascotFloat {
          0%,
          100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-6px);
          }
        }
      `}</style>

      {/* Floating Draggable Robot Mascot */}
      {!open && (
        <button
          ref={mascotRef}
          type="button"
          onPointerDown={handleMascotPointerDown}
          aria-label="Ask System Assistance"
          style={
            mascotPos
              ? { left: `${mascotPos.x}px`, top: `${mascotPos.y}px` }
              : undefined
          }
          className={`no-print group fixed z-50 flex touch-none select-none items-center bg-transparent p-0 focus:outline-none ${
            mascotPos ? '' : 'bottom-4 right-4 sm:bottom-5 sm:right-5'
          } ${isDragging ? 'cursor-grabbing' : 'cursor-grab hover:cursor-pointer'}`}
        >
          <span
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-amber-400/50 bg-gradient-to-r from-[#181411] via-[#1f1916] to-[#14171c] px-3.5 py-1.5 text-xs font-bold tracking-wide text-white shadow-[0_8px_24px_rgba(0,0,0,0.45),0_0_16px_rgba(249,115,22,0.22)] opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100 ${
              labelOnRight
                ? 'left-full ml-2.5 -translate-x-2'
                : 'right-full mr-2.5 translate-x-2'
            }`}
          >
            <span className="text-orange-400">Ask</span>{' '}
            <span className="text-amber-100">System Assistance</span>
          </span>

          <img
            src="/images/boss-mascot.png"
            alt="BOSS AI Mascot"
            draggable={false}
            style={
              isDragging
                ? undefined
                : { animation: 'bossMascotFloat 3.2s ease-in-out infinite' }
            }
            className="h-16 w-16 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.42)] transition-transform duration-200 group-hover:scale-105 sm:h-24 sm:w-24"
          />
        </button>
      )}

      {/* Expanded Chat Panel (matching Login Page Glassmorphic Industrial UI) */}
      {open && (
        <div className="no-print fixed bottom-3 left-3 right-3 z-50 sm:bottom-5 sm:left-auto sm:right-5">
        <div className="flex h-[580px] max-h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-2xl border border-orange-400/35 bg-gradient-to-b from-[#331e10]/95 via-[#161517]/98 to-[#0e1014] text-white shadow-[0_24px_60px_rgba(0,0,0,0.75),0_0_45px_rgba(249,115,22,0.18)] backdrop-blur-xl sm:max-h-[calc(100vh-36px)] sm:w-[420px]">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 bg-black/30 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-[#ff8a1e] to-[#ea580c] text-white shadow-[0_4px_14px_rgba(249,115,22,0.45)] ring-2 ring-orange-500/30">
                <HardHat className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-wide text-white">
                    BOSS <span className="text-orange-500">AI</span>
                  </span>
                  <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                    {ROLE_LABELS[profile.role_name] ?? profile.role_name}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">Live Inventory &amp; Fleet Assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClear}
                title="New Conversation"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleClear}
                title="Clear Chat History"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Minimize"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Suggested Prompts Strip */}
          <div className="border-b border-white/10 bg-black/20 px-3 py-2">
            <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-orange-400">
              <Sparkles className="h-3 w-3" /> Suggested Questions
            </div>
            <div className="table-scroll flex gap-1.5 overflow-x-auto pb-1">
              {prompts.map((p) => (
                <button
                  key={p.question}
                  type="button"
                  disabled={loading}
                  onClick={() => sendMessage(p.question)}
                  className="shrink-0 rounded-full border border-orange-500/30 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-orange-400 hover:bg-orange-500/20 hover:text-white disabled:opacity-50"
                >
                  {p.question}
                </button>
              ))}
            </div>
          </div>

          {/* Messages Area */}
          <div className="table-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 ${
                    m.role === 'user'
                      ? 'bg-gradient-to-r from-[#ff7a00] to-[#f25c05] text-xs font-medium text-white shadow-sm'
                      : 'border border-white/10 bg-white/[0.06] text-slate-100'
                  }`}
                >
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  ) : (
                    <FormattedReply content={m.content} />
                  )}
                </div>
                {m.role === 'assistant' && m.id !== 'welcome' && (
                  <button
                    type="button"
                    onClick={() => handleCopy(m.id, m.content)}
                    className="mt-1 inline-flex items-center gap-1 px-1 text-[10px] text-slate-400 hover:text-orange-400"
                  >
                    {copiedId === m.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-start">
                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 text-xs text-slate-300">
                  <span className="flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400" />
                  </span>
                  <span>BOSS is checking live system records...</span>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="border-t border-white/10 bg-black/35 p-3"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask BOSS about inventory, POs, fleet..."
                disabled={loading}
                className="dark-input flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500/50 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message to BOSS"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-[#ff7a00] to-[#f25c05] text-white shadow-sm transition-all hover:from-[#ff8c1a] hover:to-[#ff6b14] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-center text-[10px] text-slate-400">
              Grounded in live BOSS TRADING records &bull; Role-scoped access
            </p>
          </form>
        </div>
        </div>
      )}
    </>
  );
}
