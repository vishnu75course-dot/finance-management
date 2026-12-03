import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, AlertCircle, Globe, Loader2 } from 'lucide-react';

interface SpeechToTextButtonProps {
  onTranscript: (transcript: string) => void;
  className?: string;
  disabled?: boolean;
}

export type SupportedLanguage = 'en-IN' | 'ta-IN' | 'en-US';

export const SpeechToTextButton: React.FC<SpeechToTextButtonProps> = ({
  onTranscript,
  className = '',
  disabled = false,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>('en-IN');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Check browser support on mount
  useEffect(() => {
    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setIsSupported(false);
    }
  }, []);

  const toggleListening = () => {
    if (!isSupported) {
      setErrorMessage('Speech recognition is not supported in this browser. Please use Google Chrome or Edge.');
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    setErrorMessage(null);
    setPermissionDenied(false);

    try {
      const SpeechRecognitionAPI =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      const recognition = new SpeechRecognitionAPI();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = selectedLang;

      recognition.onstart = () => {
        setIsListening(true);
        setIsProcessing(false);
        setErrorMessage(null);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        setIsProcessing(true);
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }

        if (transcript.trim()) {
          onTranscript(transcript.trim());
        }
        setIsProcessing(false);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        setIsListening(false);
        setIsProcessing(false);

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setPermissionDenied(true);
          setErrorMessage('Microphone access denied. Please allow microphone permissions in your browser settings.');
        } else if (event.error === 'no-speech') {
          setErrorMessage('No speech detected. Please try speaking closer to the microphone.');
        } else if (event.error === 'network') {
          setErrorMessage('Network error during speech recognition. Please check your internet connection.');
        } else {
          setErrorMessage(`Speech recognition error: ${event.error || 'Failed to capture voice'}`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setIsProcessing(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      setIsListening(false);
      setIsProcessing(false);
      setErrorMessage(err?.message || 'Failed to initialize microphone');
    }
  };

  return (
    <div className={`relative flex items-center gap-1.5 ${className}`}>
      {/* Language Selector Dropdown */}
      <div className="relative inline-flex items-center">
        <select
          value={selectedLang}
          onChange={(e) => setSelectedLang(e.target.value as SupportedLanguage)}
          title="Select voice input language"
          disabled={disabled || isListening}
          className="appearance-none bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs py-1.5 pl-6 pr-2 rounded-lg border border-slate-200 cursor-pointer outline-none focus:ring-1 focus:ring-brand-accent transition-all"
        >
          <option value="en-IN">EN (India)</option>
          <option value="ta-IN">தமிழ் (Tamil)</option>
          <option value="en-US">EN (US)</option>
        </select>
        <Globe size={12} className="absolute left-2 text-slate-500 pointer-events-none" />
      </div>

      {/* Mic Button */}
      <button
        type="button"
        onClick={toggleListening}
        disabled={disabled || !isSupported}
        title={
          !isSupported
            ? 'Speech recognition not supported in this browser'
            : isListening
            ? 'Listening... Click to stop'
            : 'Click to speak'
        }
        className={`relative p-2.5 rounded-xl font-bold transition-all flex items-center justify-center ${
          !isSupported
            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
            : isListening
            ? 'bg-rose-500 text-white shadow-lg shadow-rose-200 animate-pulse scale-105 ring-4 ring-rose-200'
            : isProcessing
            ? 'bg-amber-500 text-white'
            : 'bg-indigo-50 hover:bg-indigo-100 text-brand-accent border border-indigo-200/80 active:scale-95'
        }`}
      >
        {isProcessing ? (
          <Loader2 size={18} className="animate-spin text-white" />
        ) : isListening ? (
          <Mic size={18} className="animate-bounce" />
        ) : !isSupported ? (
          <MicOff size={18} />
        ) : (
          <Mic size={18} />
        )}
      </button>

      {/* Listening status pill */}
      {isListening && (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-200 animate-pulse">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
          Listening ({selectedLang === 'ta-IN' ? 'தமிழ்' : 'English'})...
        </span>
      )}

      {/* Error alert tooltip */}
      {errorMessage && (
        <div className="absolute top-full left-0 mt-2 z-50 p-2.5 bg-rose-50 border border-rose-200 rounded-xl shadow-lg max-w-xs text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 text-rose-500 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">{permissionDenied ? 'Permission Blocked' : 'Voice Input Issue'}</p>
            <p className="mt-0.5 text-[11px] text-rose-600">{errorMessage}</p>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-400 hover:text-rose-700 font-bold ml-1"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
