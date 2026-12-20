import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import AccountSection, { primaryButton } from '../../components/account/AccountSection.jsx';
import ConfirmDialog from '../../components/admin/ConfirmDialog.jsx';
import FormField from '../../components/common/FormField.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { deleteRoom, listRooms, saveRoom } from '../../services/room-fit-service.js';
import { formatM, keepMm, mmToM } from '../../utils/length.js';
import './decision-tools.css';

const numberFields = [
  ['placementWidthMm', 'Chiều rộng vị trí đặt (m)'],
  ['placementDepthMm', 'Chiều dài / sâu vị trí đặt (m)'],
  ['placementHeightMm', 'Chiều cao vị trí đặt (m)'],
  ['doorWidthMm', 'Chiều rộng cửa đi qua (m)'],
  ['floorAreaM2', 'Diện tích phòng (m²)'],
  ['occupantCount', 'Số người sử dụng'],
];
const lengthKeys = new Set(['placementWidthMm', 'placementDepthMm', 'placementHeightMm', 'doorWidthMm']);
const yesNoFields = [['powerAvailable', 'Có nguồn điện phù hợp?'], ['waterSupply', 'Có nguồn cấp nước?'], ['drainage', 'Có đường thoát nước?']];
const blankRoom = Object.fromEntries(['name', ...numberFields.map(([key]) => key), ...yesNoFields.map(([key]) => key)].map(key => [key, '']));
const idle = { busy: false, error: '', errors: {}, notice: '' };

// "" là chưa biết nên gửi null, không phải 0/false; server kiểm tra lại mọi giá trị.
const toPayload = (form, stored) => ({
  name: form.name,
  ...Object.fromEntries(numberFields.map(([key]) => [key, form[key] === '' ? null : lengthKeys.has(key) ? keepMm(form[key], stored?.[key]) : Number(form[key])])),
  ...Object.fromEntries(yesNoFields.map(([key]) => [key, form[key] === '' ? null : form[key] === 'yes'])),
});
const toForm = room => ({
  name: room.name,
  ...Object.fromEntries(numberFields.map(([key]) => [key, room[key] === null ? '' : lengthKeys.has(key) ? mmToM(room[key]) : room[key]])),
  ...Object.fromEntries(yesNoFields.map(([key]) => [key, room[key] === null ? '' : room[key] ? 'yes' : 'no'])),
});
const roomSummary = room => [room.placementWidthMm && `R ${formatM(room.placementWidthMm)}`, room.placementDepthMm && `S ${formatM(room.placementDepthMm)}`, room.placementHeightMm && `C ${formatM(room.placementHeightMm)}`].filter(Boolean).join(' × ') || 'Chưa có kích thước vị trí đặt';

// HOME-01: tab tài khoản quản lý hồ sơ FitCheck; trang FitCheck và bộ lọc sản phẩm dùng lại hồ sơ này.
export default function FitProfilesPage() {
  const [rooms, setRooms] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(blankRoom);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(idle);
  const [removing, setRemoving] = useState(null);
  const [removeState, setRemoveState] = useState({ busy: false, error: '' });

  useEffect(() => {
    let active = true;
    setLoadError('');
    listRooms()
      .then(items => { if (active) setRooms(items); })
      .catch(error => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, [reload]);

  // room = null là thêm mới.
  const openForm = room => { setForm(room ? toForm(room) : blankRoom); setEditingId(room?.id ?? null); setSaving(idle); setFormOpen(true); };
  const closeForm = () => { if (!saving.busy) setFormOpen(false); };
  const setField = key => value => setForm(current => ({ ...current, [key]: value }));

  const submitRoom = async event => {
    event.preventDefault();
    if (saving.busy) return;
    setSaving({ ...idle, busy: true });
    try {
      const saved = await saveRoom(editingId, toPayload(form, rooms.find(room => room.id === editingId)));
      setRooms(current => editingId ? current.map(room => room.id === saved.id ? saved : room) : [saved, ...current]);
      setFormOpen(false);
      setSaving({ ...idle, notice: `Đã lưu hồ sơ "${saved.name}".` });
    } catch (error) { setSaving({ ...idle, error: error.message, errors: error.errors || {} }); }
  };

  const confirmRemove = async () => {
    setRemoveState({ busy: true, error: '' });
    try {
      await deleteRoom(removing.id);
      setRooms(current => current.filter(room => room.id !== removing.id));
      setRemoving(null);
      setRemoveState({ busy: false, error: '' });
    } catch (error) { setRemoveState({ busy: false, error: error.message }); }
  };

  const addButton = <button type="button" className={primaryButton} onClick={() => openForm(null)}><Plus size={16} aria-hidden="true" />Thêm hồ sơ</button>;

  return <AccountSection eyebrow="Tài khoản" title="Hồ sơ FitCheck" description="Kích thước chỗ đặt trong nhà, dùng để kiểm tra và lọc sản phẩm." actions={rooms !== null && addButton} className="acc-legacy">
    {saving.notice && <p className="hc-success" role="status">{saving.notice}</p>}
    <div className="hc-card">
      {loadError ? <><p className="hc-error" role="alert">{loadError}</p><button className="hc-button hc-button--outline" type="button" onClick={() => setReload(value => value + 1)}>Thử lại</button></>
        : rooms === null ? <p className="hc-muted" role="status">Đang tải hồ sơ FitCheck…</p>
          : rooms.length === 0 ? <div className="dt-placeholder">Chưa có hồ sơ nào. Bấm “Thêm hồ sơ” để tạo hồ sơ đầu tiên.</div>
            : <ul className="dt-room-list">{rooms.map(room => <li key={room.id}><div><b>{room.name}</b><small>{roomSummary(room)}</small></div><span className="dt-room-actions"><button className="hc-button hc-button--outline" type="button" aria-label={`Sửa ${room.name}`} onClick={() => openForm(room)}><Pencil size={16} aria-hidden="true" /></button><button className="hc-button hc-button--outline" type="button" aria-label={`Xóa ${room.name}`} onClick={() => { setRemoveState({ busy: false, error: '' }); setRemoving(room); }}><Trash2 size={16} aria-hidden="true" /></button></span></li>)}</ul>}
    </div>
    {formOpen && <Dialog title={editingId ? 'Sửa hồ sơ' : 'Thêm hồ sơ'} subtitle="Nhập theo mét (32 cm = 0,32 m), bỏ trống nếu chưa biết." className="ds-dialog--md" onClose={closeForm}
      footer={<button className="hc-button" type="submit" form="fit-profile-form" disabled={saving.busy}>{saving.busy ? 'Đang lưu…' : editingId ? 'Lưu thay đổi' : 'Lưu hồ sơ'}</button>}>
      <form id="fit-profile-form" className="hc-form dt-room-form" noValidate onSubmit={submitRoom}>
        <FormField id="room-name" label="Tên không gian" required maxLength={120} placeholder="Ví dụ: Góc bếp" value={form.name} onChange={setField('name')} error={saving.errors.name} />
        <div className="hc-form-grid">{numberFields.map(([key, label]) => <FormField key={key} id={`room-${key}`} label={label} type="number" min={key === 'occupantCount' ? '1' : '0.01'} step={key === 'occupantCount' ? '1' : '0.01'} placeholder="Chưa nhập" value={form[key]} onChange={setField(key)} error={saving.errors[key] && lengthKeys.has(key) ? 'Nhập số mét lớn hơn 0, tối đa 100.' : saving.errors[key]} />)}</div>
        <div className="hc-form-grid">{yesNoFields.map(([key, label]) => <div className="hc-field" key={key}><label htmlFor={`room-${key}`}>{label}</label><select id={`room-${key}`} value={form[key]} onChange={event => setField(key)(event.target.value)}><option value="">Chưa rõ</option><option value="yes">Có</option><option value="no">Không</option></select></div>)}</div>
        {saving.error && <p className="hc-error" role="alert">{saving.error}</p>}
      </form>
    </Dialog>}
    {removing && <ConfirmDialog title="Xóa hồ sơ này?" description="Hồ sơ sẽ không còn dùng được cho FitCheck và bộ lọc sản phẩm." summary={removing.name} confirmLabel="Xóa hồ sơ" busy={removeState.busy} error={removeState.error} onConfirm={confirmRemove} onCancel={() => setRemoving(null)} />}
  </AccountSection>;
}
