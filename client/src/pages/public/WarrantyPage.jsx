import { useId, useRef, useState } from 'react';
import { AlertCircle, ClipboardList, PackageCheck, Search, ShieldCheck, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TermMeter } from '../../components/warranty/WarrantyParts.jsx';
import { readApiError } from '../../components/warranty/warranty-labels.js';
import { useAuth } from '../../context/auth-context.js';
import { warrantyService } from '../../services/warranty-service.js';

const codePattern = /^BH-\d{8}-[A-Z0-9]{6}$/;
const modes = {
  code: { label: 'Mã phiếu bảo hành', placeholder: 'BH-20261209-ABC123', hint: 'Mã có dạng BH-YYYYMMDD-XXXXXX, ghi trên phiếu hoặc trong mục Bảo hành của tài khoản.' },
  serial: { label: 'Số serial thiết bị', placeholder: 'Nhập số serial trên tem máy', hint: 'Số serial in trên tem sản phẩm, hoặc bạn đã lưu trong mục Thiết bị của tôi.' },
};

// Tra cứu công khai: chỉ hiện tên sản phẩm, ngày bắt đầu/kết thúc và trạng thái; không có thông tin cá nhân.
export default function WarrantyPage() {
  const { user } = useAuth() || {};
  const [mode, setMode] = useState('code');
  const [value, setValue] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const inputId = useId();
  const sequence = useRef(0);

  function validate(text) {
    if (!text) return `Nhập ${mode === 'code' ? 'mã phiếu bảo hành' : 'số serial'} để tra cứu.`;
    if (mode === 'code' && !codePattern.test(text.toUpperCase())) return 'Mã phiếu chưa đúng định dạng BH-YYYYMMDD-XXXXXX.';
    if (mode === 'serial' && text.length > 100) return 'Số serial tối đa 100 ký tự.';
    return '';
  }

  async function submit(event) {
    event.preventDefault();
    if (state.status === 'loading') return;
    const text = value.trim();
    const problem = validate(text);
    if (problem) { setState({ status: 'invalid', message: problem }); return; }
    const current = ++sequence.current;
    setState({ status: 'loading' });
    try {
      const data = await warrantyService.lookup(mode === 'code' ? { code: text.toUpperCase() } : { serial: text });
      if (current === sequence.current) setState({ status: 'found', warranty: data.warranty });
    } catch (error) {
      if (current !== sequence.current) return;
      const { message, fields } = readApiError(error);
      setState(error.status === 404 ? { status: 'missing', message } : error.status === 429 ? { status: 'limited', message } : error.status === 422 ? { status: 'invalid', message: Object.values(fields)[0] || message } : { status: 'error', message });
    }
  }

  const changeMode = next => { setMode(next); setValue(''); setState({ status: 'idle' }); };
  const customer = user?.role === 'CUSTOMER';

  return <main className="wr-public">
    <div className="wr-public__inner">
      <nav aria-label="Đường dẫn" className="wr-crumbs"><Link to="/">Trang chủ</Link><span aria-hidden="true">/</span><span aria-current="page">Bảo hành</span></nav>
      <div className="wr-hero">
        <div>
          <span className="wr-eyebrow">BẢO HÀNH & SỬA CHỮA</span>
          <h1>Kiểm tra bảo hành chỉ trong vài giây</h1>
          <p className="wr-hero__lead">Nhập mã phiếu bảo hành hoặc số serial để xem sản phẩm còn bảo hành bao lâu. Cần sửa chữa? Đăng nhập để gửi yêu cầu và theo dõi từng bước xử lý.</p>
          <ol className="wr-hero__steps">
            <li><span><b>Tra cứu</b> hạn bảo hành bằng mã phiếu hoặc serial.</span></li>
            <li><span><b>Gửi yêu cầu</b> kèm mô tả lỗi, ảnh và lịch hẹn mong muốn.</span></li>
            <li><span><b>Theo dõi</b> tiến độ và nhận thông báo ở mỗi bước.</span></li>
          </ol>
          <div className="wr-actions" style={{ justifyContent: 'flex-start', marginTop: 24 }}>
            {customer && <Link className="wr-btn" to="/account/warranty"><PackageCheck size={17} aria-hidden="true" />Thiết bị & yêu cầu của tôi</Link>}
            {!user && <Link className="wr-btn" to="/account/warranty"><Wrench size={17} aria-hidden="true" />Đăng nhập để gửi yêu cầu</Link>}
            <Link className="wr-btn wr-btn--outline" to="/products">Xem sản phẩm</Link>
          </div>
        </div>

        <section className="wr-card wr-lookup" aria-labelledby="warranty-lookup">
          <h2 id="warranty-lookup" className="wr-sr">Tra cứu bảo hành</h2>
          <div className="wr-lookup__tabs" role="tablist" aria-label="Cách tra cứu">
            {Object.entries(modes).map(([key, item]) => <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => changeMode(key)}>{key === 'code' ? 'Mã phiếu' : 'Số serial'}</button>)}
          </div>
          <form className="wr-form" onSubmit={submit} noValidate>
            <div className="wr-field">
              <label htmlFor={inputId}>{modes[mode].label}</label>
              <input id={inputId} value={value} onChange={event => { setValue(event.target.value); if (state.status === 'invalid') setState({ status: 'idle' }); }} placeholder={modes[mode].placeholder} autoComplete="off" spellCheck="false" maxLength={100}
                aria-invalid={state.status === 'invalid'} aria-describedby={`${inputId}-hint`} style={mode === 'code' ? { textTransform: 'uppercase' } : undefined} />
              <span id={`${inputId}-hint`} className={state.status === 'invalid' ? 'wr-field__error' : 'wr-field__hint'} role={state.status === 'invalid' ? 'alert' : undefined}>{state.status === 'invalid' ? state.message : modes[mode].hint}</span>
            </div>
            <button className="wr-btn" type="submit" disabled={state.status === 'loading'}><Search size={17} aria-hidden="true" />{state.status === 'loading' ? 'Đang tra cứu…' : 'Tra cứu bảo hành'}</button>
          </form>

          <div aria-live="polite">
            {state.status === 'found' && <div className="wr-result">
              <div><span className="wr-eyebrow">Kết quả</span><h2>{state.warranty.productName}</h2></div>
              {!state.warranty.replaced && <TermMeter term={state.warranty} />}
              {state.warranty.replaced && <p className="wr-alert wr-alert--info"><AlertCircle size={16} aria-hidden="true" />Phiếu này đã được thay bằng phiếu mới sau khi đổi máy nên không còn dùng để yêu cầu bảo hành. Hạn bảo hành được giữ nguyên ở phiếu mới.</p>}
              {state.warranty.replaced ? null : state.warranty.status === 'EXPIRED'
                ? <p className="wr-field__hint">Sản phẩm đã hết hạn bảo hành. Bạn vẫn có thể gửi yêu cầu sửa chữa tính phí sau khi đăng nhập.</p>
                : <p className="wr-field__hint">{customer ? <>Muốn gửi yêu cầu bảo hành? Chọn thiết bị trong <Link to="/account/warranty">mục Bảo hành</Link> của tài khoản.</> : 'Muốn gửi yêu cầu bảo hành? Đăng nhập rồi chọn thiết bị trong mục Bảo hành.'}</p>}
            </div>}
            {['missing', 'limited', 'error'].includes(state.status) && <div className="wr-result wr-result--error" role="alert">
              <h2>{state.status === 'missing' ? 'Không tìm thấy phiếu bảo hành' : state.status === 'limited' ? 'Bạn tra cứu quá nhiều lần' : 'Chưa tra cứu được'}</h2>
              <p className="wr-field__hint">{state.status === 'missing' ? 'Hãy kiểm tra lại mã hoặc số serial. Nếu vẫn không thấy, đăng nhập và xem trong mục Bảo hành của tài khoản.' : state.message}</p>
            </div>}
          </div>
        </section>
      </div>

      <div className="wr-policy">
        <section className="wr-card" aria-labelledby="warranty-prepare"><ClipboardList size={24} aria-hidden="true" /><h2 id="warranty-prepare">Chuẩn bị khi gửi yêu cầu</h2>
          <ul><li>Mô tả lỗi rõ ràng (từ 20 ký tự) và tối đa 5 ảnh.</li><li>Chọn sửa tại nhà hoặc mang máy tới cửa hàng.</li><li>Ngày và khung giờ bạn thuận tiện.</li></ul></section>
        <section className="wr-card" aria-labelledby="warranty-terms"><ShieldCheck size={24} aria-hidden="true" /><h2 id="warranty-terms">Thời hạn và điều kiện</h2>
          <p>Thời hạn tính từ ngày đơn hàng hoàn tất và tùy từng sản phẩm. Hết hạn hoặc lỗi do người dùng, cửa hàng sẽ báo giá để bạn xác nhận trước khi sửa.</p></section>
        <section className="wr-card" aria-labelledby="warranty-swap"><PackageCheck size={24} aria-hidden="true" /><h2 id="warranty-swap">Đổi máy mới</h2>
          <p>Nếu thiết bị không sửa được trong bảo hành, cửa hàng đổi máy cùng loại. Phiếu bảo hành mới giữ nguyên ngày hết hạn của phiếu cũ.</p></section>
      </div>
    </div>
  </main>;
}
