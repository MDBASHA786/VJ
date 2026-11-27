import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function VoiceAssistantButton() {
  const navigate = useNavigate();
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [confirmApproveModal, setConfirmApproveModal] = useState(false);

  const speak = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };

  const handleCommand = (raw: string) => {
    const cmd = raw.toLowerCase();
    setTranscript(raw);
    if (cmd.includes('impact') || cmd.includes('bom') || cmd.includes('runway')) {
      speak('Opening Network Impact Analysis.');
      navigate('/network-impact');
    } else if (cmd.includes('compare') || cmd.includes('plan')) {
      speak('Opening Recovery Planning comparison.');
      navigate('/recovery-planning');
    } else if (cmd.includes('approve')) {
      // Safety gate: never auto-approve via voice; require explicit confirmation screen
      speak('Opening approval confirmation. Explicit controller confirmation is required.');
      setConfirmApproveModal(true);
    } else if (cmd.includes('passenger')) {
      speak('Opening Passenger Management.');
      navigate('/passengers');
    } else if (cmd.includes('command') || cmd.includes('radar')) {
      speak('Opening Operations Command Center.');
      navigate('/command-center');
    } else {
      speak('Command recognized. Navigating to Approval Workspace.');
      navigate('/approval-workspace');
    }
  };

  const toggleVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Rec) {
      const manual = window.prompt(
        'Browser SpeechRecognition unavailable. Type a voice command (e.g., "Show me the impact of BOM runway closure", "Compare Plan A and Plan B", "Approve Plan B"):'
      );
      if (manual) handleCommand(manual);
      return;
    }

    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript ?? '';
      if (text) handleCommand(text);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <>
      <button
        type="button"
        className="header-icon-btn"
        onClick={toggleVoice}
        title={transcript ? `Voice Assistant (Last: "${transcript}")` : 'Voice Controller Assistant'}
        aria-label="Voice Controller Assistant"
        style={{ color: listening ? 'var(--color-critical)' : undefined }}
      >
        {listening ? <MicOff size={16} /> : <Mic size={16} />}
      </button>

      {confirmApproveModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div style={{ background: 'var(--color-surface)', padding: 20, borderRadius: 'var(--radius-lg)', maxWidth: 420, width: '90%', border: '1px solid var(--color-border-strong)' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 'var(--text-base)' }}>Voice Approval Confirmation</h3>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 14 }}>
              Heard: <strong>&ldquo;{transcript}&rdquo;</strong>. For operational safety, voice commands never auto-approve plans. Proceed to Approval Workspace to review constraints and confirm?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => setConfirmApproveModal(false)}
                style={{ padding: '6px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', background: 'transparent', cursor: 'pointer', fontSize: 'var(--text-xs)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmApproveModal(false);
                  navigate('/approval-workspace');
                }}
                style={{ padding: '6px 12px', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--color-primary)', color: '#fff', cursor: 'pointer', fontSize: 'var(--text-xs)', fontWeight: 600 }}
              >
                Open Approval Workspace →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
