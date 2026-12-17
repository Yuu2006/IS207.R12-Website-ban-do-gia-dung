import { useEffect, useRef, useState } from 'react';
import { confirmEmailChange, requestEmailChange } from '../../services/auth-service.js';
import { emailChangeErrors } from '../../utils/account-validation.js';
import FormField from '../common/FormField.jsx';

const RESEND_SECONDS = 30;

// Đổi email đăng nhập (CUS-04): email mới + mật khẩu hiện tại → mã 6 số gửi tới email mới → xác nhận.
// onClose nhận email mới khi đã đổi xong, chuỗi rỗng khi hủy; trang cha làm mới phiên sau khi đóng.
export default function EmailDialog({ currentEmail, onClose }) {
  const dialog = useRef(null);
  const [step, setStep] = useState('request');
  const [values, setValues] = useState({ newEmail: '', currentPassword: '', code: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  useEffect(() => {
    if (remaining <= 0) return undefined;
    const timer = setTimeout(() => setRemaining(current => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  useEffect(() => {
    if (step === 'confirm') document.getElementById('email-code')?.focus();
    if (step === 'done') document.getElementById('email-done')?.focus();
  }, [step]);

  // Ô nhập bị khóa lúc gửi nên mất focus; máy chủ báo lỗi thì đưa con trỏ về ô cần sửa.
  useEffect(() => {
    if (busy || !(error || errors.newEmail || errors.currentPassword)) return;
    const field = step === 'confirm' ? 'code' : errors.currentPassword && !errors.newEmail ? 'currentPassword' : 'newEmail';
    document.getElementById(`email-${field}`)?.focus();
  }, [busy]);

  function change(field, value) { setValues(current => ({ ...current, [field]: value })); setErrors(current => ({ ...current, [field]: '' })); setError(''); }

  function showErrors(next) {
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) document.getElementById(`email-${first}`)?.focus();
    return Boolean(first);
  }

  // Dùng cho cả lần gửi đầu và gửi lại; mỗi lần gửi làm mã cũ hết hiệu lực.
  async function sendCode() {
    setBusy(true); setError('');
    try {
      const next = await requestEmailChange({ newEmail: values.newEmail.trim(), currentPassword: values.currentPassword });
      setChallenge(next);
      setValues(current => ({ ...current, code: '' }));
      setErrors({});
      setRemaining(RESEND_SECONDS);
      setStep('confirm');
    } catch (err) {
      const fields = err.errors || {};
      if (step === 'request' && (fields.newEmail || fields.currentPassword)) setErrors(fields);
      else setError(err.message);
    } finally { setBusy(false); }
  }

  function submitRequest(event) {
    event.preventDefault();
    if (busy || showErrors(emailChangeErrors(values, currentEmail))) return;
    sendCode();
  }

  async function submitCode(event) {
    event.preventDefault();
    if (busy || showErrors(/^\d{6}$/.test(values.code) ? {} : { code: 'Hãy nhập mã xác nhận gồm 6 chữ số.' })) return;
    setBusy(true); setError('');
    try {
      await confirmEmailChange({ challengeId: challenge.challengeId, code: values.code });
      setStep('done');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  function back() { setStep('request'); setErrors({}); setError(''); }
  const close = () => dialog.current.close();

  return <dialog ref={dialog} className="hc-dialog" aria-labelledby="email-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => onClose(step === 'done' ? challenge.email : '')}>
    {step === 'request' && <form className="hc-form" noValidate onSubmit={submitRequest}><h2 id="email-title">Đổi email đăng nhập</h2>
      <p className="hc-muted">Email hiện tại: <strong>{currentEmail}</strong></p>
      <FormField id="email-newEmail" label="Email mới" type="email" value={values.newEmail} onChange={value => change('newEmail', value)} error={errors.newEmail} required autoComplete="email" placeholder="ten@gmail.com" maxLength={255} disabled={busy} />
      <FormField id="email-currentPassword" label="Mật khẩu hiện tại" type="password" value={values.currentPassword} onChange={value => change('currentPassword', value)} error={errors.currentPassword} required autoComplete="current-password" maxLength={200} disabled={busy} />
      {error && <p className="hc-error" role="alert">{error}</p>}
      <div className="hc-form-footer"><span className="hc-muted">Mã xác nhận sẽ được gửi tới email mới.</span><span className="hc-dialog-actions"><button className="hc-button hc-button--outline" type="button" disabled={busy} onClick={close}>Hủy</button><button className="hc-button" type="submit" disabled={busy}>{busy ? 'Đang gửi mã…' : 'Gửi mã'}</button></span></div>
    </form>}

    {step === 'confirm' && <form className="hc-form" noValidate onSubmit={submitCode}><h2 id="email-title">Nhập mã xác nhận</h2>
      <p className="hc-muted" role="status">{challenge.emailSent
        ? <>Mã 6 chữ số đã gửi tới <strong>{challenge.email}</strong>, có hiệu lực trong 5 phút. Nếu chưa thấy, hãy xem mục Thư rác.</>
        : <>Chưa cấu hình gửi email: mã tạm cho <strong>{challenge.email}</strong> là <strong className="acc-preview-code">{challenge.previewCode}</strong>, có hiệu lực trong 5 phút.</>}</p>
      <FormField id="email-code" label="Mã xác nhận" value={values.code} onChange={value => change('code', value.replace(/\D/g, '').slice(0, 6))} error={errors.code} required autoComplete="one-time-code" inputMode="numeric" maxLength={6} disabled={busy} />
      {error && <p className="hc-error" role="alert">{error}</p>}
      <p><button className="hc-text-button" type="button" disabled={busy || remaining > 0} onClick={sendCode}>{remaining > 0 ? `Gửi lại mã sau ${remaining}s` : 'Gửi lại mã'}</button></p>
      <div className="hc-form-footer"><button className="hc-button hc-button--outline" type="button" disabled={busy} onClick={back}>Quay lại</button><button className="hc-button" type="submit" disabled={busy}>{busy ? 'Đang xác nhận…' : 'Xác nhận'}</button></div>
    </form>}

    {step === 'done' && <div className="hc-form"><h2 id="email-title">Đã đổi email</h2>
      <p role="status">Từ lần sau, hãy đăng nhập bằng <strong>{challenge.email}</strong>. Email cũ không còn dùng để đăng nhập được nữa.</p>
      <div className="hc-form-footer"><span /><button id="email-done" className="hc-button" type="button" onClick={close}>Xong</button></div>
    </div>}
  </dialog>;
}
