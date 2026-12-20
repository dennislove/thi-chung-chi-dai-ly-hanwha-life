'use client';

import React, { useState, useEffect, useRef } from 'react';

// Interfaces matching backend schema
interface RawQuestion {
  id: number;
  question: string;
  options: string[];
  answer: number;
}

interface ProcessedQuestion {
  id: number;
  questionText: string;
  options: string[];
  originalAnswer: number;
  correctAnswer: number;
  shuffled: boolean;
}

interface QuestionsDatabase {
  [key: string]: RawQuestion[];
}





export default function Home() {
  // Screens: 'auth' | 'dashboard' | 'exam' | 'result'
  const [screen, setScreen] = useState<'auth' | 'dashboard' | 'exam' | 'result'>('auth');

  // Registration State
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitTimeStr, setSubmitTimeStr] = useState('');
  const [sheetSyncStatus, setSheetSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [attemptNumber, setAttemptNumber] = useState<number | null>(null);

  // Quiz database & setup
  const [questionsData, setQuestionsData] = useState<QuestionsDatabase | null>(null);
  const [mode, setMode] = useState<'luyen-thi' | 'thi-thu' | ''>('');
  const [selectedExamId, setSelectedExamId] = useState<string>('de_1');
  const [currentExamQuestions, setCurrentExamQuestions] = useState<ProcessedQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [selectedReviewQuestionIdx, setSelectedReviewQuestionIdx] = useState<number | null>(null);

  // Quiz tracking
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [viewedQuestions, setViewedQuestions] = useState<Record<number, boolean>>({});

  // Timer states
  const [timeLeft, setTimeLeft] = useState(3600); // 60 minutes
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [timeSpent, setTimeSpent] = useState(0);

  // Modals & effects
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [confettiList, setConfettiList] = useState<{ id: number; left: string; delay: string; color: string; size: string }[]>([]);

  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const hasSubmittedRef = useRef(false);
  const handleSubmitExamRef = useRef<(force?: boolean) => void>(() => {});

  // Clean metadata tag prefixes from question text
  const cleanQuestionText = (text: string): string => {
    const prefixRegex = /^(?:\[?Đề\s*\d+\s*-\s*Câu\s*(?:số\s*)?\d+\]?|Câu\s*\d+[:\s\-]*|\[?Câu\s*\d+\]?)\s*/i;
    return text.replace(prefixRegex, '').trim();
  };



  // Fisher-Yates shuffle
  const shuffleArray = <T,>(array: T[]): T[] => {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  // Fetch exam questions on load & register PWA Service Worker
  useEffect(() => {
    fetch('/api/questions')
      .then(res => {
        if (!res.ok) throw new Error('Failed to load questions.');
        return res.json();
      })
      .then(data => setQuestionsData(data))
      .catch(err => console.error('Error fetching questions:', err));

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

      if (isLocalhost) {
        // Unregister any active service worker in local dev mode to prevent HMR and hot-reload loops
        navigator.serviceWorker.getRegistrations().then(registrations => {
          for (const registration of registrations) {
            registration.unregister();
            console.log('SW: Unregistered service worker in local development mode to avoid dev caching loops.');
          }
        });
      } else {
        window.addEventListener('load', () => {
          navigator.serviceWorker.register('/service-worker.js')
            .then(reg => console.log('Service Worker registered successfully!', reg.scope))
            .catch(err => console.error('Service Worker registration failed:', err));
        });
      }
    }
  }, []);

  // Timer interval controller
  useEffect(() => {
    if (screen === 'exam' && mode === 'thi-thu') {
      timerIntervalRef.current = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [screen, mode]);

  // Auto-submit cleanly when countdown reaches 0
  useEffect(() => {
    if (screen === 'exam' && mode === 'thi-thu' && timeLeft === 0) {
      handleSubmitExamRef.current(true);
    }
  }, [timeLeft, screen, mode]);

  // Track viewed questions
  useEffect(() => {
    if (screen === 'exam' && currentExamQuestions.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setViewedQuestions(prev => ({ ...prev, [currentQuestionIndex]: true }));
    }
  }, [currentQuestionIndex, screen, currentExamQuestions]);

  // Handles starting/preparing the exam
  const handleStartExam = () => {
    if (!questionsData || !questionsData[selectedExamId]) {
      alert('Dữ liệu bộ đề này chưa khả dụng.');
      return;
    }

    const rawList = questionsData[selectedExamId];

    // 1. Shuffling questions (Fisher-Yates)
    const shuffledQuestions = shuffleArray(rawList);

    // 2. Conditional Shuffling of answers (Disabled completely per user request)
    const processed = shuffledQuestions.map((q, idx) => {
      const cleanText = cleanQuestionText(q.question);
      const shouldShuffle = false; // Always false to prevent shuffling answer options

      let finalOptions = [...q.options];
      let correctIdx = q.answer;

      if (shouldShuffle) {
        const mapped = q.options.map((opt, i) => ({ text: opt, originalIndex: i }));
        const shuffledOptions = shuffleArray(mapped);

        finalOptions = shuffledOptions.map(item => item.text);
        correctIdx = shuffledOptions.findIndex(item => item.originalIndex === q.answer);
      }

      return {
        id: q.id || idx + 1,
        questionText: cleanText,
        options: finalOptions,
        originalAnswer: q.answer,
        correctAnswer: correctIdx,
        shuffled: shouldShuffle
      };
    });

    // Reset quiz stats
    hasSubmittedRef.current = false;
    setSheetSyncStatus('idle');
    setAttemptNumber(null);
    setCurrentExamQuestions(processed);
    setCurrentQuestionIndex(0);
    setSelectedReviewQuestionIdx(null);
    setUserAnswers({});
    setViewedQuestions({ 0: true });
    setTimeLeft(3600); // 60 minutes
    setStartTime(new Date());
    setSubmitTimeStr('');
    setScreen('exam');
  };

  // Select Option Handler
  const handleSelectOption = (qIdx: number, optIdx: number) => {
    // Under Practice Mode, candidate cannot change answer once selected
    if (mode === 'luyen-thi' && userAnswers[qIdx] !== undefined) {
      return;
    }
    setUserAnswers(prev => ({ ...prev, [qIdx]: optIdx }));
  };

  // Render navigation grid status classes
  const getGridItemClass = (idx: number) => {
    let base = 'grid-item';
    if (currentQuestionIndex === idx) base += ' active';

    if (userAnswers[idx] !== undefined) {
      base += ' answered-mock'; // Green cell for all answered questions in both modes
    } else if (viewedQuestions[idx]) {
      base += ' viewed-unanswered'; // Red cell for viewed but unanswered questions
    } else {
      base += ' unviewed'; // Gray cell for unviewed questions
    }
    return base;
  };

  // Confetti triggering mechanism
  const triggerFireworks = () => {
    const list = Array.from({ length: 50 }).map((_, i) => ({
      id: i,
      left: Math.random() * 100 + 'vw',
      delay: Math.random() * 2 + 's',
      color: ['#ff6600', '#ff9900', '#ffd700', '#2ecc71', '#3498db'][Math.floor(Math.random() * 5)],
      size: Math.random() * 8 + 6 + 'px'
    }));
    setConfettiList(list);

    // Clean up confetti after 5 seconds
    setTimeout(() => {
      setConfettiList([]);
    }, 5000);
  };

  // Persist exam result to Google Sheets (separated by Thi thử / Luyện thi sheet)
  const saveExamResultToSheet = async (
    correctCount: number,
    totalQuestions: number,
    examMode: 'luyen-thi' | 'thi-thu'
  ) => {
    setSheetSyncStatus('saving');
    try {
      const response = await fetch('/api/exam-results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cheDo: examMode,
          hoTen: name.trim(),
          vanPhong: office.trim(),
          deThi: `Đề số ${selectedExamId.replace('de_', '')}`,
          soCauDung: correctCount,
          tongCau: totalQuestions,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.saved) {
        setSheetSyncStatus('error');
        return;
      }

      if (typeof data.lanThi === 'number') {
        setAttemptNumber(data.lanThi);
      }
      setSheetSyncStatus('saved');
    } catch (err) {
      console.error('Failed to save exam result to Google Sheet:', err);
      setSheetSyncStatus('error');
    }
  };

  // Submit and evaluate exam
  function handleSubmitExam(force = false) {
    if (!force) {
      setShowConfirmModal(true);
      return;
    }

    if (hasSubmittedRef.current) {
      return;
    }
    hasSubmittedRef.current = true;

    setShowConfirmModal(false);
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);

    // Evaluate times
    const endTime = new Date();
    const elapsed = startTime ? Math.floor((endTime.getTime() - startTime.getTime()) / 1000) : 0;
    setTimeSpent(elapsed);

    // Capture submit time (formatted as HH:MM:SS DD/MM/YYYY)
    const now = new Date();
    const formattedDate = now.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    const formattedTime = now.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    setSubmitTimeStr(`${formattedTime} ngày ${formattedDate}`);

    // Calculate score
    let correct = 0;
    currentExamQuestions.forEach((q, idx) => {
      if (userAnswers[idx] === q.correctAnswer) correct++;
    });

    // Fireworks when passed (>= 35/40)
    if (correct >= 35) {
      triggerFireworks();
    }

    if (mode === 'thi-thu' || mode === 'luyen-thi') {
      void saveExamResultToSheet(correct, currentExamQuestions.length, mode);
    }

    setScreen('result');
  }

  useEffect(() => {
    handleSubmitExamRef.current = handleSubmitExam;
  });

  const handleLoginAndMode = (selectedMode: 'luyen-thi' | 'thi-thu') => {
    if (!name.trim()) {
      alert('Vui lòng nhập Họ và tên người làm bài trước khi bắt đầu!');
      return;
    }
    if (password === '88888888') {
      setName(name.trim());
      setOffice(office.trim());
      setMode(selectedMode);
      setScreen('dashboard');
    } else {
      alert('Mật khẩu không chính xác! Vui lòng kiểm tra lại.');
    }
  };

  // Calculate score values
  const scoreCorrectCount = currentExamQuestions.reduce((acc, q, idx) => {
    return userAnswers[idx] === q.correctAnswer ? acc + 1 : acc;
  }, 0);

  const isPassed = scoreCorrectCount >= 35;

  return (
    <div className="app-container notranslate" translate="no">


      {/* CONFETTI ANIMATION PANELS */}
      {confettiList.map(item => (
        <div
          key={item.id}
          className="confetti"
          style={{
            left: item.left,
            animationDelay: item.delay,
            backgroundColor: item.color,
            width: item.size,
            height: item.size
          }}
        />
      ))}


      {screen === 'auth' && (
        <main className="screen active" style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%' }}>

          <div className="vidi-portal-banner" style={{
            background: 'linear-gradient(135deg, var(--primary-color) 0%, #ff8833 100%)',
            borderRadius: 'var(--radius-md)',
            padding: '40px 24px',
            textAlign: 'center',
            color: 'white',
            boxShadow: 'var(--shadow-md)',
            position: 'relative',
            overflow: 'hidden',
            border: '1px solid rgba(255, 255, 255, 0.1)'
          }}>

            {/* Corner Logo Badge */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              position: 'absolute',
              top: '20px',
              left: '20px'
            }} className="vidi-banner-header">
              <div style={{
                background: 'white',
                borderRadius: '8px',
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
              }}>
                <img src="/logo.png" alt="Hanwha Logo" style={{ height: '36px', objectFit: 'contain' }} />
              </div>
            </div>

            {/* Portal Titles */}
            <div style={{ marginTop: '30px' }}>
              <p className="vidi-portal-subtitle">
                Hệ thống ôn luyện thi chứng chỉ BHNT cơ bản
              </p>
              <h2 className="vidi-portal-title">
                BỘ PHẬN HUẤN LUYỆN - KÊNH ĐẠI LÝ
                <br />
                HANWHA LIFE VIỆT NAM
              </h2>
            </div>
          </div>

          {/* Three Landing Cards Grid */}
          <div className="landing-grid">
            {/* Column 1: HƯỚNG DẪN */}
            <div className="landing-card" onClick={() => setShowInstructionsModal(true)} style={{ cursor: 'pointer' }}>
              <h3 className="landing-card-title">HƯỚNG DẪN</h3>
              <div className="landing-card-icon">📋</div>
              <p className="landing-card-link">
                BẤM VÀO ĐÂY ĐỂ XEM HƯỚNG DẪN
              </p>
              <p className="landing-card-desc">
                Hướng dẫn thao tác làm bài thi, sơ đồ phím tắt và quy chế thi chứng chỉ đại lý bảo hiểm.
              </p>
            </div>

            {/* Column 2: HỌC VIÊN */}
            <div className="landing-card active-card">
              <h3 className="landing-card-title">HỌC VIÊN</h3>

              <form onSubmit={(e) => e.preventDefault()} style={{ marginTop: '16px', width: '100%' }}>
                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label htmlFor="name-input" style={{ fontSize: '0.8rem', fontWeight: 700 }}>Họ và tên người làm bài</label>
                  <input
                    id="name-input"
                    type="text"
                    className="form-control"
                    placeholder="Nhập họ và tên của bạn"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    style={{ padding: '10px 12px', fontSize: '0.9rem' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label htmlFor="office-input" style={{ fontSize: '0.8rem', fontWeight: 700 }}>Văn phòng (không bắt buộc)</label>
                  <input
                    id="office-input"
                    type="text"
                    className="form-control"
                    placeholder="Nhập tên văn phòng (có thể bỏ qua)"
                    value={office}
                    onChange={(e) => setOffice(e.target.value)}
                    style={{ padding: '10px 12px', fontSize: '0.9rem' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label htmlFor="password-input" style={{ fontSize: '0.8rem', fontWeight: 700 }}>Mật khẩu</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <input
                      id="password-input"
                      type={showPassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="Nhập mật khẩu"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      style={{ padding: '10px 40px 10px 12px', fontSize: '0.9rem', width: '100%' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#64748b',
                      }}
                    >
                      {showPassword ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                          <line x1="1" y1="1" x2="23" y2="23"></line>
                        </svg>
                      ) : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                          <circle cx="12" cy="12" r="3"></circle>
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="auth-actions" style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleLoginAndMode('luyen-thi')}
                    style={{ width: '100%', padding: '12px 16px', fontSize: '0.95rem', background: 'var(--primary-color)', color: 'white', fontWeight: 700 }}
                  >
                    📚 ĐĂNG NHẬP LUYỆN THI
                  </button>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => handleLoginAndMode('thi-thu')}
                    style={{ width: '100%', padding: '12px 16px', fontSize: '0.95rem', fontWeight: 700 }}
                  >
                    ⏱️ ĐĂNG NHẬP THI THỬ
                  </button>
                </div>
              </form>
            </div>


          </div>
        </main>
      )}

      {/* SCREEN 2: EXAM TABS DASHBOARD */}
      {screen === 'dashboard' && (
        <section className="screen active">
          <div className="dashboard-header">
            <div className="user-profile">
              <p>Chào mừng thí sinh</p>
              <h2>{name}</h2>
              {office && (
                <p style={{ opacity: 0.9, fontSize: '0.9rem', marginTop: '4px' }}>
                  Văn phòng: {office}
                </p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
                <span className="badge-mode" style={{ marginTop: 0 }}>
                  Chế độ: {mode === 'luyen-thi' ? 'Luyện thi' : 'Thi thử (60 phút)'}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm-switch"
                  onClick={() => setMode(mode === 'luyen-thi' ? 'thi-thu' : 'luyen-thi')}
                  style={{
                    padding: '6px 14px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    border: '1px solid rgba(255,255,255,0.3)',
                    color: '#ffffff',
                    background: 'rgba(255,255,255,0.15)',
                    borderRadius: '20px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                >
                  🔄 Đổi sang {mode === 'luyen-thi' ? 'Thi thử' : 'Luyện thi'}
                </button>
              </div>
            </div>
            <div className="dashboard-meta">
              <div className="meta-item">
                <span className="meta-value">12</span>
                <span className="meta-label">Bộ Đề Thi</span>
              </div>
              <div className="meta-item">
                <span className="meta-value">40</span>
                <span className="meta-label">Câu/Đề</span>
              </div>
              <div className="meta-item">
                <span className="meta-value">35/40</span>
                <span className="meta-label">Điểm Đạt</span>
              </div>
            </div>
          </div>

          <div className="tabs-container">
            <div className="tabs-header">
              {Array.from({ length: 12 }).map((_, i) => {
                const examId = `de_${i + 1}`;
                return (
                  <button
                    key={examId}
                    type="button"
                    className={`tab-btn ${selectedExamId === examId ? 'active' : ''}`}
                    onClick={() => setSelectedExamId(examId)}
                  >
                    ĐỀ {i + 1}
                  </button>
                );
              })}
            </div>

            <div className="exam-detail-panel">
              <div className="exam-info">
                <h3>Đề thi số {selectedExamId.replace('de_', '')} - Chứng chỉ Cơ bản</h3>
                <p>40 câu hỏi trắc nghiệm</p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStartExam}
              >
                Bắt đầu làm bài ngay
              </button>
            </div>
          </div>
        </section>
      )}

      {/* SCREEN 3: EXAM PLAYING ROOM */}
      {screen === 'exam' && currentExamQuestions.length > 0 && (
        <section className="screen active">
          {/* Top Bar with legends and countdown timer */}
          <div className="exam-top-bar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', gap: '16px', flexWrap: 'wrap', background: 'white', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 12px', fontSize: '0.8rem', fontWeight: 700 }}
                onClick={() => {
                  const confirmed = window.confirm("Bạn có chắc chắn muốn thoát khỏi bài làm? Mọi tiến trình sẽ bị hủy bỏ.");
                  if (confirmed) {
                    setScreen('dashboard');
                  }
                }}
              >
                &larr; Thoát
              </button>
              <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.9rem', marginLeft: '8px' }}>Chú ý:</span>
              <span style={{ padding: '4px 10px', background: '#f8fafc', border: '1px solid #cbd5e1', color: '#1e293b', borderRadius: '4px', fontSize: '0.8rem' }}>Chưa xem</span>
              <span style={{ padding: '4px 10px', background: '#008000', color: 'white', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>Đã trả lời</span>
              <span style={{ padding: '4px 10px', background: '#ef4444', color: 'white', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>Đã xem chưa trả lời</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <span className="badge-mode-indicator" style={{
                fontWeight: 700,
                fontSize: '0.85rem',
                color: 'var(--primary-color)',
                background: 'var(--primary-light)',
                padding: '6px 12px',
                borderRadius: '4px',
                border: '1px solid rgba(255, 102, 0, 0.2)'
              }}>
                Chế độ: {mode === 'luyen-thi' ? '📚 Luyện thi' : '⏱️ Thi thử'}
              </span>
              {mode === 'thi-thu' && (
                <div style={{ textAlign: 'right', lineHeight: 1.2 }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Thời gian còn lại:</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'red' }}>
                    {Math.floor(timeLeft / 3600)}:{String(Math.floor((timeLeft % 3600) / 60)).padStart(2, '0')}:{String(timeLeft % 60).padStart(2, '0')}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="test-layout">
            <div className="quiz-main">
              <div className="quiz-card" style={{ border: '1px solid #a3b8cc', padding: '24px', background: 'white', borderRadius: '6px' }}>
                <div className="question-block" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="notranslate" translate="no" style={{ fontSize: '1.2rem', fontWeight: 800, color: '#e65c00' }}>
                    Câu {String(currentQuestionIndex + 1).padStart(2, '0')}
                  </div>
                  <div style={{ fontSize: '1.1rem', color: '#000000', lineHeight: '1.6', fontWeight: 500 }}>
                    {currentExamQuestions[currentQuestionIndex].questionText}
                  </div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#e65c00', marginTop: '16px' }}>
                    Câu trả lời
                  </div>
                </div>

                <div
                  className="options-list"
                  style={{
                    marginTop: '12px',
                    pointerEvents: mode === 'luyen-thi' && userAnswers[currentQuestionIndex] !== undefined ? 'none' : 'auto'
                  }}
                >
                  {currentExamQuestions[currentQuestionIndex].options.map((opt, optIdx) => {
                    const prefix = String.fromCharCode(65 + optIdx);
                    let classNames = 'option-item';

                    const selectedIdx = userAnswers[currentQuestionIndex];
                    const isAnswered = selectedIdx !== undefined;

                    if (selectedIdx === optIdx) {
                      classNames += ' selected';
                    }

                    if (mode === 'luyen-thi' && isAnswered) {
                      const isCorrectOpt = optIdx === currentExamQuestions[currentQuestionIndex].correctAnswer;
                      const isUserChoice = selectedIdx === optIdx;

                      if (isCorrectOpt) {
                        classNames += ' correct';
                      } else if (isUserChoice) {
                        classNames += ' incorrect';
                      }
                    }

                    return (
                      <div
                        key={optIdx}
                        className={classNames}
                        onClick={() => handleSelectOption(currentQuestionIndex, optIdx)}
                      >
                        <input
                          type="radio"
                          checked={selectedIdx === optIdx}
                          readOnly
                          className={`radio-input-custom ${mode === 'luyen-thi' && isAnswered
                            ? optIdx === currentExamQuestions[currentQuestionIndex].correctAnswer
                              ? 'radio-correct'
                              : selectedIdx === optIdx
                                ? 'radio-incorrect'
                                : ''
                            : ''
                            }`}
                        />
                        <div className="option-text">
                          <strong className="notranslate" translate="no">{prefix}.</strong> {opt}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="quiz-actions" style={{ marginTop: '24px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => setCurrentQuestionIndex(prev => prev - 1)}
                    style={{ padding: '8px 20px', fontSize: '0.9rem' }}
                  >
                    &larr; Câu trước
                  </button>

                  {currentQuestionIndex < currentExamQuestions.length - 1 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setCurrentQuestionIndex(prev => prev + 1)}
                      style={{ padding: '8px 20px', fontSize: '0.9rem' }}
                    >
                      Câu tiếp &rarr;
                    </button>
                  )}
                </div>
              </div>

              {/* Center-aligned 'Kết thúc bài thi' button */}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}>
                <button
                  type="button"
                  className="btn-ket-thuc"
                  onClick={() => handleSubmitExam(false)}
                >
                  Kết thúc bài thi
                </button>
              </div>
            </div>

            {/* SIDEBAR METRICS */}
            <div className="quiz-sidebar">
              <div className="sidebar-card" style={{ padding: '16px', background: 'white', border: '1px solid var(--border-color)' }}>
                <div className="sidebar-title">
                  <span>Bản Đồ Câu Hỏi</span>
                </div>

                <div className="question-grid">
                  {currentExamQuestions.map((_, idx) => (
                    <div
                      key={idx}
                      className={`${getGridItemClass(idx)} notranslate`}
                      translate="no"
                      onClick={() => setCurrentQuestionIndex(idx)}
                    >
                      Câu {String(idx + 1).padStart(2, '0')}
                    </div>
                  ))}
                </div>

                <div className="progress-bar-container" style={{ marginTop: '16px' }}>
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${(Object.keys(userAnswers).length / currentExamQuestions.length) * 100}%`
                    }}
                  />
                </div>

              </div>
            </div>
          </div>
        </section>
      )}

      {/* SCREEN 4: RESULTS */}
      {screen === 'result' && (
        <section className="screen active" style={{ maxWidth: '100%' }}>
          <div className="results-layout-container">
            {/* Left Column: Score Card */}
            <div className="results-card results-score-panel">
              <div className={`status-circle ${isPassed ? 'pass' : 'fail'}`}>
                {isPassed ? '🏆' : '❌'}
              </div>
              <h2 className={`result-status-title ${isPassed ? 'pass' : 'fail'}`}>
                {isPassed ? 'ĐẠT YÊU CẦU' : 'KHÔNG ĐẠT'}
              </h2>
              <div className="result-score-summary">
                {scoreCorrectCount}<span>/{currentExamQuestions.length}</span>
              </div>

              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginTop: '10px' }}>
                (Điểm đạt yêu cầu từ 35 câu đúng trở lên)
              </p>



              {/* DYNAMIC FEEDBACK MESSAGE */}
              <div style={{
                margin: '20px auto 0',
                padding: '16px 20px',
                borderRadius: 'var(--radius-sm)',
                borderWidth: '1px',
                borderStyle: 'solid',
                fontSize: '1.05rem',
                fontWeight: '600',
                lineHeight: '1.5',
                maxWidth: '570px',
                textAlign: 'center',
                backgroundColor: scoreCorrectCount >= 35
                  ? 'var(--success-light)'
                  : scoreCorrectCount >= 30
                    ? '#fffbeb'
                    : 'var(--error-light)',
                borderColor: scoreCorrectCount >= 35
                  ? 'var(--success-color)'
                  : scoreCorrectCount >= 30
                    ? '#f59e0b'
                    : 'var(--error-color)',
                color: scoreCorrectCount >= 35
                  ? 'var(--success-color)'
                  : scoreCorrectCount >= 30
                    ? '#d97706'
                    : 'var(--error-color)',
              }}>
                {scoreCorrectCount >= 35 && "🏆 Chúc mừng bạn đã xuất sắc hoàn thành bài thi!!"}
                {scoreCorrectCount >= 30 && scoreCorrectCount < 35 && "⚡ Bạn chỉ cần cố gắng thêm chút nữa sẽ đạt!! Cố lên!"}
                {scoreCorrectCount < 30 && "📚 Bạn hãy dành nhiều thời gian ôn luyện để cải thiện kết quả"}
              </div>

              <div className="result-detail-grid">
                <div className="result-detail-item">
                  <span className="result-detail-val">{name}</span>
                  <span className="result-detail-lbl">Học viên</span>
                </div>
                <div className="result-detail-item">
                  <span className="result-detail-val">Đề số {selectedExamId.replace('de_', '')}</span>
                  <span className="result-detail-lbl">Đề thi</span>
                </div>
                {office && (
                  <div className="result-detail-item" style={{ gridColumn: 'span 2', borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px' }}>
                    <span className="result-detail-val">{office}</span>
                    <span className="result-detail-lbl">Văn phòng</span>
                  </div>
                )}
                <div className="result-detail-item" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px' }}>
                  <span className="result-detail-val">{mode === 'luyen-thi' ? 'Luyện tập' : 'Thi thử'}</span>
                  <span className="result-detail-lbl">Chế độ</span>
                </div>
                <div className="result-detail-item" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px' }}>
                  <span className="result-detail-val">
                    {Math.floor(timeSpent / 60)} phút {timeSpent % 60} giây
                  </span>
                  <span className="result-detail-lbl">Thời gian làm bài</span>
                </div>
                <div className="result-detail-item" style={{ gridColumn: 'span 2', borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px' }}>
                  <span className="result-detail-val">{submitTimeStr || 'Vừa xong'}</span>
                  <span className="result-detail-lbl">Thời gian nộp bài</span>
                </div>
              </div>

              {(mode === 'thi-thu' || mode === 'luyen-thi') && sheetSyncStatus !== 'idle' && (
                <div
                  style={{
                    marginBottom: '16px',
                    padding: '10px 14px',
                    borderRadius: '6px',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    backgroundColor:
                      sheetSyncStatus === 'saved'
                        ? '#f0fdf4'
                        : sheetSyncStatus === 'error'
                          ? '#fef2f2'
                          : '#eff6ff',
                    color:
                      sheetSyncStatus === 'saved'
                        ? '#15803d'
                        : sheetSyncStatus === 'error'
                          ? '#b91c1c'
                          : '#1d4ed8',
                    border: `1px solid ${
                      sheetSyncStatus === 'saved'
                        ? '#bbf7d0'
                        : sheetSyncStatus === 'error'
                          ? '#fecaca'
                          : '#bfdbfe'
                    }`,
                  }}
                >
                  {sheetSyncStatus === 'saving' && '⏳ Đang lưu kết quả vào Google Sheet...'}
                  {sheetSyncStatus === 'saved' &&
                    `✅ Đã lưu kết quả vào sheet "${mode === 'luyen-thi' ? 'Luyện thi' : 'Thi thử'}"${attemptNumber ? ` (Lần thứ ${attemptNumber})` : ''}`}
                  {sheetSyncStatus === 'error' &&
                    '⚠️ Chưa lưu được kết quả lên Google Sheet (vui lòng kiểm tra cấu hình webhook).'}
                </div>
              )}

              <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', marginBottom: '10px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleStartExam}
                >
                  Làm lại đề này
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setScreen('dashboard')}
                >
                  Về trang chủ
                </button>
              </div>
            </div>

            {/* Right Column */}
            {mode === 'luyen-thi' ? (
              <div className="results-details-list" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <h2 className="results-grid-title" style={{ marginBottom: '8px', textAlign: 'left' }}>
                  CHI TIẾT ĐÁP ÁN
                </h2>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic', marginBottom: '8px' }}>
                  💡 Xem chi tiết đáp án đúng/sai của tất cả 40 câu hỏi ôn tập dưới đây.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxHeight: '80vh', overflowY: 'auto', paddingRight: '8px' }}>
                  {currentExamQuestions.map((question, qIdx) => {
                    const userChoiceIdx = userAnswers[qIdx];
                    const isCorrect = userChoiceIdx === question.correctAnswer;
                    return (
                      <div
                        key={qIdx}
                        className="review-question-card"
                        style={{
                          padding: '16px',
                          background: 'white',
                          border: '1px solid var(--border-color)',
                          borderRadius: '8px',
                          borderLeft: isCorrect
                            ? '5px solid var(--success-color)'
                            : userChoiceIdx === undefined
                              ? '5px solid #94a3b8'
                              : '5px solid var(--error-color)',
                          boxShadow: 'var(--shadow-sm)',
                          textAlign: 'left'
                        }}
                      >
                        <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="notranslate" translate="no">Câu {qIdx + 1}</span>
                          <span
                            className="notranslate"
                            translate="no"
                            style={{
                              fontSize: '0.8rem',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              fontWeight: 600,
                              color: 'white',
                              backgroundColor: isCorrect
                                ? 'var(--success-color)'
                                : userChoiceIdx === undefined
                                  ? '#94a3b8'
                                  : 'var(--error-color)'
                            }}
                          >
                            {isCorrect ? 'Đúng' : userChoiceIdx === undefined ? 'Chưa có câu trả lời' : 'Sai'}
                          </span>
                        </div>
                        <p style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '12px', color: '#1e293b', lineHeight: '1.5' }}>
                          {question.questionText}
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {question.options.map((opt, optIdx) => {
                            const prefix = String.fromCharCode(65 + optIdx);
                            const isCorrectOpt = optIdx === question.correctAnswer;
                            const isUserChoice = userChoiceIdx === optIdx;

                            let optBg = 'transparent';
                            let optBorder = '1px solid var(--border-color)';
                            let badge = null;

                            if (isCorrectOpt) {
                              optBg = 'var(--success-light)';
                              optBorder = '1px solid var(--success-color)';
                              badge = (
                                <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--success-color)', fontWeight: 700 }}>
                                  Đáp án đúng
                                </span>
                              );
                            } else if (isUserChoice) {
                              optBg = 'var(--error-light)';
                              optBorder = '1px solid var(--error-color)';
                              badge = (
                                <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--error-color)', fontWeight: 700 }}>
                                  Bạn chọn (Sai)
                                </span>
                              );
                            }

                            return (
                              <div
                                key={optIdx}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  padding: '10px 12px',
                                  borderRadius: '6px',
                                  background: optBg,
                                  border: optBorder,
                                  fontSize: '0.9rem'
                                }}
                              >
                                <span className="notranslate" translate="no" style={{ fontWeight: 700, marginRight: '8px' }}>{prefix}.</span>
                                <span style={{ color: 'var(--text-main)' }}>{opt}</span>
                                {badge}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="results-grid-table-container" style={{ position: 'relative' }}>
                {/* Legend Badges */}
                <div className="results-grid-header" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', flexWrap: 'wrap' }} className="notranslate" translate="no">
                    <span className="results-grid-legend-label">Chú ý:</span>
                    <div className="results-grid-legend-badges">
                      <span className="results-grid-legend-badge unanswered notranslate" translate="no">Chưa có câu trả lời</span>
                      <span className="results-grid-legend-badge correct notranslate" translate="no">Đúng</span>
                      <span className="results-grid-legend-badge incorrect notranslate" translate="no">Sai</span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '4px' }}>
                    💡 Click vào cột số câu hỏi hoặc ô trả lời trong bảng để hiển thị chi tiết câu hỏi và đáp án ở dưới.
                  </div>
                </div>

                {/* Title */}
                <h2 className="results-grid-title">KẾT QUẢ THI</h2>

                {/* Table Block 1: Questions 1-20 */}
                <div className="results-table-block-wrapper">
                  <table className="results-table-block notranslate" translate="no">
                    <thead>
                      <tr>
                        <th className="header-corner-cell">Câu hỏi</th>
                        {Array.from({ length: 20 }).map((_, i) => {
                          const qIdx = i;
                          const isSelectedQuestion = selectedReviewQuestionIdx === qIdx;
                          return (
                            <th
                              key={i}
                              onClick={() => setSelectedReviewQuestionIdx(qIdx)}
                              className={isSelectedQuestion ? 'selected-column-header' : ''}
                              style={{ cursor: 'pointer' }}
                            >
                              {i + 1}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {/* Rows A, B, C, D, E unified across all exam sets */}
                      {Array.from({
                        length: 5
                      }).map((_, rIdx) => {
                        const letter = String.fromCharCode(65 + rIdx);
                        return (
                          <tr key={letter}>
                            <td className="row-label-cell notranslate" translate="no">{letter}</td>
                            {Array.from({ length: 20 }).map((_, colIdx) => {
                              const qIdx = colIdx;
                              const question = currentExamQuestions[qIdx];
                              const userChoiceIdx = userAnswers[qIdx];

                              // Check if question exists and has this option index
                              const hasOption = question && rIdx < question.options.length;
                              const isSelected = hasOption && userChoiceIdx === rIdx;
                              const isCorrect = isSelected && userChoiceIdx === question.correctAnswer;

                              let cellClass = "cell-empty";
                              if (isSelected) {
                                cellClass = isCorrect ? "cell-correct" : "cell-incorrect";
                              }

                              const isSelectedQuestion = selectedReviewQuestionIdx === qIdx;

                              return (
                                <td
                                  key={colIdx}
                                  className={`cell-option ${cellClass} ${isSelectedQuestion ? 'selected-column-cell' : ''} notranslate`}
                                  translate="no"
                                  onClick={() => setSelectedReviewQuestionIdx(qIdx)}
                                  style={{ cursor: 'pointer' }}
                                >
                                  {isSelected ? letter : ""}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Table Block 2: Questions 21-40 */}
                <div className="results-table-block-wrapper">
                  <table className="results-table-block notranslate" translate="no">
                    <thead>
                      <tr>
                        <th className="header-corner-cell">Câu hỏi</th>
                        {Array.from({ length: 20 }).map((_, i) => {
                          const qIdx = i + 20;
                          const isSelectedQuestion = selectedReviewQuestionIdx === qIdx;
                          return (
                            <th
                              key={i}
                              onClick={() => setSelectedReviewQuestionIdx(qIdx)}
                              className={isSelectedQuestion ? 'selected-column-header' : ''}
                              style={{ cursor: 'pointer' }}
                            >
                              {i + 21}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {/* Rows A, B, C, D, E unified across all exam sets */}
                      {Array.from({
                        length: 5
                      }).map((_, rIdx) => {
                        const letter = String.fromCharCode(65 + rIdx);
                        return (
                          <tr key={letter}>
                            <td className="row-label-cell notranslate" translate="no">{letter}</td>
                            {Array.from({ length: 20 }).map((_, colIdx) => {
                              const qIdx = colIdx + 20;
                              const question = currentExamQuestions[qIdx];
                              const userChoiceIdx = userAnswers[qIdx];

                              // Check if question exists and has this option index
                              const hasOption = question && rIdx < question.options.length;
                              const isSelected = hasOption && userChoiceIdx === rIdx;
                              const isCorrect = isSelected && userChoiceIdx === question.correctAnswer;

                              let cellClass = "cell-empty";
                              if (isSelected) {
                                cellClass = isCorrect ? "cell-correct" : "cell-incorrect";
                              }

                              const isSelectedQuestion = selectedReviewQuestionIdx === qIdx;

                              return (
                                <td
                                  key={colIdx}
                                  className={`cell-option ${cellClass} ${isSelectedQuestion ? 'selected-column-cell' : ''} notranslate`}
                                  translate="no"
                                  onClick={() => setSelectedReviewQuestionIdx(qIdx)}
                                  style={{ cursor: 'pointer' }}
                                >
                                  {isSelected ? letter : ""}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Question Detail Panel styled as Overlay */}
                {selectedReviewQuestionIdx !== null && currentExamQuestions[selectedReviewQuestionIdx] && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: 50,
                      pointerEvents: 'none',
                      backgroundColor: 'rgba(255, 255, 255, 0.45)', // translucent background, not blurred, keep table visible
                      borderRadius: 'var(--radius-lg)',
                    }}
                  >
                    <div
                      className="selected-question-preview"
                      style={{
                        padding: '24px',
                        background: 'white',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--radius-md)',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                        textAlign: 'left',
                        maxWidth: '90%',
                        width: '640px',
                        maxHeight: '90%',
                        overflowY: 'auto',
                        position: 'relative',
                        pointerEvents: 'auto', // allow interactions on the card itself
                      }}
                    >
                      {/* Close button */}
                      <button
                        type="button"
                        onClick={() => setSelectedReviewQuestionIdx(null)}
                        style={{
                          position: 'absolute',
                          top: '16px',
                          right: '16px',
                          background: 'none',
                          border: 'none',
                          fontSize: '1.6rem',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          color: 'var(--text-muted)',
                          transition: 'color 0.2s',
                          padding: '4px',
                          lineHeight: 1,
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.color = 'var(--primary-color)'}
                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                      >
                        &times;
                      </button>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingRight: '32px' }}>
                        <h3 className="notranslate" translate="no" style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--primary-color)' }}>
                          Chi tiết câu hỏi {selectedReviewQuestionIdx + 1}
                        </h3>
                        <span
                          className="notranslate"
                          translate="no"
                          style={{
                            fontSize: '0.8rem',
                            padding: '4px 10px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            color: 'white',
                            backgroundColor: userAnswers[selectedReviewQuestionIdx] === currentExamQuestions[selectedReviewQuestionIdx].correctAnswer
                              ? 'var(--success-color)'
                              : userAnswers[selectedReviewQuestionIdx] === undefined
                                ? '#94a3b8'
                                : 'var(--error-color)'
                          }}
                        >
                          {userAnswers[selectedReviewQuestionIdx] === currentExamQuestions[selectedReviewQuestionIdx].correctAnswer
                            ? 'Đúng'
                            : userAnswers[selectedReviewQuestionIdx] === undefined
                              ? 'Chưa có câu trả lời'
                              : 'Sai'}
                        </span>
                      </div>

                      <p style={{ fontWeight: 600, fontSize: '1rem', color: '#1e293b', marginBottom: '16px', lineHeight: '1.5' }}>
                        {currentExamQuestions[selectedReviewQuestionIdx].questionText}
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {currentExamQuestions[selectedReviewQuestionIdx].options.map((opt, optIdx) => {
                          const prefix = String.fromCharCode(65 + optIdx);
                          const isCorrectOpt = optIdx === currentExamQuestions[selectedReviewQuestionIdx].correctAnswer;
                          const isUserChoice = userAnswers[selectedReviewQuestionIdx] === optIdx;

                          let optBg = 'transparent';
                          let optBorder = '1px solid var(--border-color)';
                          let badge = null;

                          if (isCorrectOpt) {
                            optBg = 'var(--success-light)';
                            optBorder = '1px solid var(--success-color)';
                            badge = <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--success-color)', fontWeight: 700 }}>Đáp án đúng</span>;
                          } else if (isUserChoice) {
                            optBg = 'var(--error-light)';
                            optBorder = '1px solid var(--error-color)';
                            badge = <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--error-color)', fontWeight: 700 }}>Bạn chọn (Sai)</span>;
                          }

                          return (
                            <div key={optIdx} style={{
                              display: 'flex',
                              alignItems: 'center',
                              padding: '12px 14px',
                              borderRadius: '6px',
                              background: optBg,
                              border: optBorder,
                              fontSize: '0.92rem'
                            }}>
                              <span className="notranslate" translate="no" style={{ fontWeight: 700, marginRight: '8px' }}>{prefix}.</span>
                              <span style={{ color: 'var(--text-main)' }}>{opt}</span>
                              {badge}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* CONFIRMATION POPUP MODAL */}
      {showConfirmModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-icon">⚠️</div>
            <h3 className="modal-title">Nộp Bài Thi</h3>
            <p className="modal-desc">
              {mode === 'luyen-thi'
                ? `Bạn đã làm ${Object.keys(userAnswers).length}/${currentExamQuestions.length} câu. Bạn có chắc chắn muốn hoàn thành bài luyện tập?`
                : `Bạn đã làm ${Object.keys(userAnswers).length}/${currentExamQuestions.length} câu. Bạn có chắc chắn muốn nộp bài thi ngay?`
              }
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowConfirmModal(false)}
              >
                Quay lại
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleSubmitExam(true)}
              >
                Xác nhận nộp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INSTRUCTIONS POPUP MODAL */}
      {showInstructionsModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '600px', textAlign: 'left' }}>
            <div className="modal-icon" style={{ textAlign: 'center', color: '#0284c7' }}>📋</div>
            <h3 className="modal-title" style={{ textAlign: 'center', color: 'var(--secondary-color)' }}>Hướng Dẫn Làm Bài Thi ĐLBH</h3>
            <div className="modal-desc" style={{ color: 'var(--text-main)', fontSize: '0.9rem', maxHeight: '300px', overflowY: 'auto', paddingRight: '8px', lineHeight: '1.6' }}>
              <p style={{ marginBottom: '8px' }}><strong>1. Chọn tính năng:</strong></p>
              <ul style={{ marginLeft: '20px', marginBottom: '12px' }}>
                <li><strong>Luyện Thi:</strong> Phù hợp khi ôn tập tự luyện, không giới hạn thời gian làm bài. Chọn đáp án biết ngay kết quả đúng/sai để đọc và ghi nhớ ngay.</li>
                <li><strong>Thi Thử:</strong> Mô phỏng phòng thi thật với thời gian đếm ngược 60 phút, được đổi đáp án trong quá trình làm bài thi, tự động nộp bài khi hết giờ.</li>
              </ul>

              <p style={{ marginBottom: '8px' }}><strong>2. Quy chế đánh giá:</strong></p>
              <ul style={{ marginLeft: '20px', marginBottom: '12px' }}>
                <li>Mỗi đề thi gồm <strong>40 câu hỏi</strong> trắc nghiệm.</li>
                <li>Bạn cần trả lời đúng từ <strong>35/40 câu</strong> trở lên để được hệ thống đánh giá <strong>ĐẠT YÊU CẦU</strong>.</li>
              </ul>

              <p style={{ marginBottom: '8px' }}><strong>3. Các phím màu sắc trên Bản đồ câu hỏi:</strong></p>
              <ul style={{ marginLeft: '20px', marginBottom: '12px' }}>
                <li>Ô màu <strong>Xám nhạt:</strong> Câu hỏi chưa xem qua.</li>
                <li>Ô màu <strong>Đỏ:</strong> Câu hỏi đã xem nhưng chưa chọn đáp án trả lời.</li>
                <li>Ô màu <strong>Xanh lá cây:</strong> Câu hỏi đã làm/chọn đáp án.</li>

              </ul>
            </div>
            <div className="modal-actions" style={{ justifyContent: 'center', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowInstructionsModal(false)}
                style={{ background: '#0284c7', border: 'none', color: 'white' }}
              >
                Đóng hướng dẫn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer>
        <p>&copy; 2026 Hanwha Life Việt Nam. Phát triển cho công tác đào tạo Đại lý Bảo hiểm Nhân thọ Cơ bản.</p>
        <p><a href="#" onClick={(e) => { e.preventDefault(); window.location.reload(); }}>Tải lại trang</a></p>
      </footer>
    </div>
  );
}
