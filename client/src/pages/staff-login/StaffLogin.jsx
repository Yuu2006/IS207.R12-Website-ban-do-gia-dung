import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { roleHome, useAuth } from '../../context/auth-context.js';
import { confirmPasswordReset, demoAccounts, demoPassword, loginStaff, requestPasswordReset, verifyPasswordReset } from '../../services/auth-service.js';
import { passwordError, roleReturnPath } from '../../utils/account-validation.js';
import './staff-login.css';

const FADE_OUT_MS = 180;

function Icon({ kind }) {
  const paths = {
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    contact: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
    code: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 10h2m2 0h2m2 0h2M7 14h2m2 0h2m2 0h2" /></>,
  };
  return <svg className="staff-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}

function InputField({ id, label, icon, value, onChange, error, hint, required = true, type = 'text', autoComplete, inputMode, maxLength, placeholder }) {
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  return <div className="staff-field">
    <label htmlFor={id}>{label}{required && <span className="staff-req" aria-hidden="true"> *</span>}</label>
    <div className={`staff-input-wrap${error ? ' has-error' : ''}`}>
      <Icon kind={icon} />
      <input id={id} name={id} type={password && visible ? 'text' : type} value={value} onChange={event => onChange(event.target.value)} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength} placeholder={placeholder} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} required={required} />
      {password && <button className="staff-reveal" type="button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>}
    </div>
    {hint && !error && <p className="staff-field-hint">{hint}</p>}
    {error && <p className="staff-field-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

function validateContact(value) {
  const contact = value.trim().replace(/[\s.\-]/g, '');
  if (!value.trim()) return 'Hãy nhập email hoặc số điện thoại.';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return '';
  if (/^(0\d{9}|\+84\d{9})$/.test(contact)) return '';
  return 'Email hoặc số điện thoại chưa hợp lệ.';
}

// Đăng nhập nội bộ và quên mật khẩu (CUS-03); audience=customer dùng lại luồng khôi phục cho khách tại /forgot-password.
export default function StaffLogin({ audience = 'staff' }) {
  const customer = audience === 'customer';
  const { refreshSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState(customer ? 'recover' : 'login');
  const [leaving, setLeaving] = useState(false);
  const [values, setValues] = useState({ identifier: '', password: '', contact: '', otp: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [resetToken, setResetToken] = useState('');
  const [remaining, setRemaining] = useState(0);
  const switchTimer = useRef(null);

  useEffect(() => () => window.clearTimeout(switchTimer.current), []);
  useEffect(() => {
    if (remaining <= 0) return undefined;
    const timer = window.setTimeout(() => setRemaining(current => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);
  useEffect(() => {
    const titles = { login: 'Đăng nhập nhân viên', recover: 'Quên mật khẩu', otp: 'Xác nhận OTP', reset: 'Mật khẩu mới', done: 'Đặt lại mật khẩu' };
    document.title = `${titles[view]} · Đồ gia dụng`;
  }, [view]);

  function switchView(next, afterSubmit = false) {
    if ((busy && !afterSubmit) || leaving || switchTimer.current !== null || next === view) return;
    const activate = () => {
      setErrors({});
      setServerError('');
      setView(next);
      setLeaving(false);
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      activate();
      return;
    }
    setLeaving(true);
    switchTimer.current = window.setTimeout(() => {
      switchTimer.current = null;
      activate();
    }, FADE_OUT_MS);
  }

  function change(key, value) {
    setValues(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: '' }));
    setServerError('');
  }

  function showError(nextErrors) {
    setErrors(nextErrors);
    const first = Object.keys(nextErrors).find(key => nextErrors[key]);
    if (first) requestAnimationFrame(() => document.getElementById(first)?.focus());
    return Boolean(first);
  }

  async function login(event) {
    event.preventDefault();
    if (busy) return;
    if (showError({ identifier: values.identifier.trim() ? '' : 'Hãy nhập tên đăng nhập hoặc email.', password: values.password ? '' : 'Hãy nhập mật khẩu.' })) return;
    setBusy(true);
    setServerError('');
    try {
      await loginStaff({ identifier: values.identifier.trim(), password: values.password });
      const session = await refreshSession();
      const from = location.state?.from;
      navigate(roleReturnPath(session.user.role, from, roleHome[session.user.role] || '/'), { replace: true });
    } catch (error) {
      setServerError(error.message || 'Không thể đăng nhập. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function requestCode(event) {
    event.preventDefault();
    if (busy || showError({ contact: validateContact(values.contact) })) return;
    setBusy(true);
    setServerError('');
    try {
      const contact = values.contact.trim();
      const response = await requestPasswordReset(contact);
      setChallenge({ ...response, contact });
      setValues(current => ({ ...current, otp: '' }));
      setRemaining(response.retryAfterSeconds ?? 30);
      switchView('otp', true);
    } catch (error) {
      setServerError(error.message || 'Không thể yêu cầu mã. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (busy || remaining > 0 || !challenge) return;
    setBusy(true);
    setServerError('');
    try {
      const response = await requestPasswordReset(challenge.contact);
      setChallenge({ ...response, contact: challenge.contact });
      setValues(current => ({ ...current, otp: '' }));
      setRemaining(response.retryAfterSeconds ?? 30);
      setErrors({});
    } catch (error) {
      setServerError(error.message || 'Không thể gửi lại mã. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    if (busy || !challenge || showError({ otp: /^\d{6}$/.test(values.otp) ? '' : 'Hãy nhập mã OTP gồm 6 chữ số.' })) return;
    setBusy(true);
    setServerError('');
    try {
      const response = await verifyPasswordReset({ challengeId: challenge.challengeId, code: values.otp });
      setResetToken(response.resetToken);
      setValues(current => ({ ...current, otp: '' }));
      switchView('reset', true);
    } catch (error) {
      setServerError(error.message || 'Mã xác nhận chưa đúng.');
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    if (busy) return;
    const nextErrors = {
      newPassword: passwordError(values.newPassword),
      confirmPassword: values.confirmPassword === values.newPassword && values.confirmPassword ? '' : 'Mật khẩu xác nhận chưa khớp.',
    };
    if (showError(nextErrors)) return;
    setBusy(true);
    setServerError('');
    try {
      await confirmPasswordReset({ resetToken, newPassword: values.newPassword });
      setValues(current => ({ ...current, newPassword: '', confirmPassword: '' }));
      setResetToken('');
      switchView('done', true);
    } catch (error) {
      setServerError(error.message || 'Không thể đặt lại mật khẩu. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const stepIndex = { recover: 1, otp: 2, reset: 3, done: 4 }[view] || 0;

  return <main className="staff-page"><div className="staff-shell">
    <aside className="staff-story" aria-label="Giới thiệu">
      <div className="staff-brand"><span className="staff-brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>HomeCare</span></div>
      <div className="staff-story-bottom">
        <h2>Nhà gọn gàng,<br />sống nhẹ nhàng.</h2>
        <p>Gia dụng chính hãng · Bảo hành minh bạch</p>
      </div>
    </aside>
    <div className="staff-card">
    <div className="staff-card-top">
      <span className="staff-kicker">{view === 'login' ? 'TÀI KHOẢN NỘI BỘ' : 'KHÔI PHỤC TÀI KHOẢN'}</span>
      {stepIndex > 0 && stepIndex <= 3 && <ol className="staff-steps" aria-label="Tiến trình khôi phục">
        <li className={stepIndex >= 1 ? 'is-active' : ''}><span>1</span>Email</li>
        <li className={stepIndex >= 2 ? 'is-active' : ''}><span>2</span>Mã OTP</li>
        <li className={stepIndex >= 3 ? 'is-active' : ''}><span>3</span>Mật khẩu mới</li>
      </ol>}
    </div>
    <div key={view} className={`staff-panel${leaving ? ' is-leaving' : ''}`}>
      {view === 'login' && <>
        <h1>Đăng nhập</h1><p className="staff-intro">Nhập email hoặc số điện thoại để truy cập khu vực quản trị và vận hành.</p>
        <form className="staff-form" noValidate onSubmit={login}>
          <InputField id="identifier" label="Email hoặc số điện thoại" icon="contact" placeholder="vd: ten@email.com hoặc 09xxxxxxxx" value={values.identifier} onChange={value => change('identifier', value)} error={errors.identifier} autoComplete="username" />
          <InputField id="password" label="Mật khẩu" icon="lock" type="password" placeholder="Nhập mật khẩu" value={values.password} onChange={value => change('password', value)} error={errors.password} autoComplete="current-password" />
          <div className="staff-link-row"><button className="staff-link" type="button" onClick={() => switchView('recover')}>Quên mật khẩu?</button></div>
          {serverError && <p className="staff-server-error" role="alert">{serverError}</p>}
          <button className="staff-primary" type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập →'}</button>
        </form>
      </>}

      {view === 'recover' && <>
        <h1>Quên mật khẩu</h1><p className="staff-intro">Nhập email hoặc số điện thoại đã đăng ký để nhận mã OTP 6 chữ số.</p>
        <form className="staff-form" noValidate onSubmit={requestCode}>
          <InputField id="contact" label="Email hoặc số điện thoại" icon="contact" value={values.contact} onChange={value => change('contact', value)} error={errors.contact} placeholder="ten@gmail.com hoặc 09xxxxxxxx" autoComplete="username" />
          {serverError && <p className="staff-server-error" role="alert">{serverError}</p>}
          <button className="staff-primary" type="submit" disabled={busy}>{busy ? 'Đang gửi mã…' : 'Gửi mã OTP →'}</button>
        </form>
      </>}

      {view === 'otp' && <>
        <button className="staff-back" type="button" onClick={() => switchView('recover')}>← Đổi email / số điện thoại</button>
        <h1>Nhập mã xác nhận</h1><p className="staff-intro">Mã OTP 6 chữ số đã gửi tới <strong>{challenge?.email || challenge?.contact}</strong>, có hiệu lực trong 5 phút.</p>
        {challenge?.emailSent
          ? <p className="staff-demo-note" role="status">Vui lòng kiểm tra Hộp thư đến (hoặc mục <strong>Thư rác / Spam</strong> nếu chưa thấy).</p>
          : challenge?.previewCode && <p className="staff-demo-note" role="status">Chưa cấu hình SMTP: mã dùng một lần tạm là <strong>{challenge.previewCode}</strong>.</p>}
        <form className="staff-form" noValidate onSubmit={verifyCode}>
          <InputField id="otp" label="Mã OTP" icon="code" value={values.otp} onChange={value => change('otp', value.replace(/\D/g, '').slice(0, 6))} error={errors.otp} placeholder="Nhập 6 chữ số" autoComplete="one-time-code" inputMode="numeric" maxLength={6} />
          {serverError && <p className="staff-server-error" role="alert">{serverError}</p>}
          <button className="staff-primary" type="submit" disabled={busy}>{busy ? 'Đang xác nhận…' : 'Xác nhận mã →'}</button>
        </form>
        <div className="staff-resend"><span>Chưa nhận được mã?</span><button className="staff-link" type="button" disabled={busy || remaining > 0} onClick={resendCode}>{remaining > 0 ? `Gửi lại sau ${remaining}s` : 'Gửi lại mã'}</button></div>
      </>}

      {view === 'reset' && <>
        <h1>Đặt mật khẩu mới</h1><p className="staff-intro">Tạo mật khẩu mới để bảo vệ tài khoản HomeCare của bạn.</p>
        <form className="staff-form" noValidate onSubmit={resetPassword}>
          <InputField id="newPassword" label="Mật khẩu mới" icon="lock" type="password" value={values.newPassword} onChange={value => change('newPassword', value)} error={errors.newPassword} placeholder="Tối thiểu 8 ký tự" hint="Ít nhất 8 ký tự, gồm cả chữ và số." autoComplete="new-password" />
          <InputField id="confirmPassword" label="Xác nhận mật khẩu mới" icon="lock" type="password" value={values.confirmPassword} onChange={value => change('confirmPassword', value)} error={errors.confirmPassword} placeholder="Nhập lại mật khẩu mới" autoComplete="new-password" />
          {serverError && <p className="staff-server-error" role="alert">{serverError}</p>}
          <button className="staff-primary" type="submit" disabled={busy}>{busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu →'}</button>
        </form>
      </>}

      {view === 'done' && <div className="staff-complete"><span className="staff-check" aria-hidden="true">✓</span><h1>Đã đặt lại mật khẩu</h1><p className="staff-intro">Mật khẩu của bạn đã được cập nhật. Các phiên đăng nhập cũ đã tự động đăng xuất.</p><button className="staff-primary" type="button" onClick={() => navigate('/login')}>Đăng nhập ngay →</button></div>}
      <p className="staff-foot-links"><Link to="/">Về trang chủ</Link>{view !== 'login' && <><span>·</span><Link to="/login" state={location.state}>Quay lại đăng nhập</Link></>}</p>
    </div>
  </div></div></main>;
}
