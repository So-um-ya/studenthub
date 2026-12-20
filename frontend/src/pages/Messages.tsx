import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, Socket } from 'socket.io-client';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/useAuth';
import { getAccessToken, messagesApi } from '../lib/api';

interface ConversationItem {
  id: string;
  otherParticipant?: { id: string; name: string };
  lastMessage?: { text: string; createdAt?: string };
  unreadCount?: number;
}

interface MessageItem {
  id: string;
  text: string;
  sender?: { id: string; name: string } | string;
  createdAt?: string;
}

const Messages = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = searchParams.get('c');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const queryClient = useQueryClient();

  const { data: conversations = [] } = useQuery<ConversationItem[]>({
    queryKey: ['conversations'],
    queryFn: async () => {
      const res = await messagesApi.conversations();
      return res.data?.data?.conversations ?? res.data?.data ?? [];
    },
    enabled: !!user,
    retry: false,
  });

  const { data: messages = [] } = useQuery<MessageItem[]>({
    queryKey: ['conversation-messages', activeId],
    queryFn: async () => {
      const res = await messagesApi.messages(activeId!);
      return res.data?.data?.messages ?? res.data?.data ?? [];
    },
    enabled: !!user && !!activeId,
    retry: false,
  });

  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    const baseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api$/, '');
    const socket: Socket = io(baseUrl, {
      auth: token ? { token } : undefined,
      withCredentials: true,
    });

    socket.on('message:new', () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (activeId) {
        queryClient.invalidateQueries({ queryKey: ['conversation-messages', activeId] });
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [user, activeId, queryClient]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      await messagesApi.sendMessage(activeId, draft.trim());
      setDraft('');
      queryClient.invalidateQueries({ queryKey: ['conversation-messages', activeId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="sh-page">
      <Navbar />

      <main className="container flex-1 py-10">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-3xl font-bold">Messages</h1>
        </div>

        {!user ? (
          <div className="sh-well space-y-3">
            <p className="font-semibold">Sign in to view your campus conversations.</p>
            <Link to="/login" className="btn btn--primary">
              Sign in
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Conversation list */}
            <aside className="md:col-span-4 sh-card p-0 overflow-hidden">
              <div className="p-4 font-semibold" style={{ borderBottom: 'var(--rule-hair) solid var(--color-rule)' }}>
                Conversations
              </div>
              {conversations.length === 0 ? (
                <p className="p-4 text-sm" style={{ color: 'var(--color-muted)' }}>
                  No conversations yet. Open a student profile to start chatting.
                </p>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                  {conversations.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSearchParams({ c: conv.id })}
                      className="w-full text-left p-4 cursor-pointer"
                      style={{
                        background:
                          activeId === conv.id ? 'var(--color-paper-2)' : 'var(--color-paper)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm truncate">
                          {conv.otherParticipant?.name || 'Conversation'}
                        </span>
                        {conv.unreadCount ? (
                          <span className="tag tag--in sh-mono-num">{conv.unreadCount}</span>
                        ) : null}
                      </div>
                      {conv.lastMessage?.text && (
                        <p className="text-xs truncate mt-1" style={{ color: 'var(--color-muted)' }}>
                          {conv.lastMessage.text}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </aside>

            {/* Active thread */}
            <section className="md:col-span-8 sh-card flex flex-col min-h-[420px]">
              {!activeId ? (
                <div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'var(--color-muted)' }}>
                  Select a conversation to read messages.
                </div>
              ) : (
                <>
                  <div className="flex-1 space-y-3 overflow-y-auto pb-4">
                    {messages.map((msg) => {
                      const senderId = typeof msg.sender === 'string' ? msg.sender : msg.sender?.id;
                      const isMine = senderId === user.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className="px-4 py-2.5 rounded-xl max-w-[75%] text-sm"
                            style={{
                              background: isMine ? 'var(--color-ink)' : 'var(--color-paper-2)',
                              color: isMine ? 'var(--color-paper)' : 'var(--color-ink)',
                              border: isMine ? 'none' : 'var(--rule-hair) solid var(--color-rule)',
                            }}
                          >
                            {msg.text}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={handleSend}
                    className="pt-4 flex gap-3"
                    style={{ borderTop: 'var(--rule-hair) solid var(--color-rule)' }}
                  >
                    <input
                      id="chat-input"
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Write a message…"
                      className="sh-input flex-1"
                    />
                    <button type="submit" disabled={sending} className="btn btn--primary shrink-0">
                      {sending ? 'Sending…' : 'Send'}
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default Messages;
