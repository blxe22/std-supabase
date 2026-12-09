import { useEffect, useState, FormEvent, ChangeEvent } from 'react'
import { Session } from '@supabase/supabase-js'
import { supabase, Student } from './lib/supabase'

const MAX_IMAGE_BYTES = 800 * 1024 // 800 KB
const STORAGE_BUCKET = 'student-images'

async function compressImageToBlob(file: File, maxBytes = MAX_IMAGE_BYTES): Promise<Blob> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'))
    image.src = dataUrl
  })

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับการย่อรูปภาพ')

  let width = img.width
  let height = img.height
  const maxDimension = 1200

  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height)
    width = Math.round(width * ratio)
    height = Math.round(height * ratio)
  }

  let quality = 0.85
  let resultBlob: Blob | null = null

  for (let attempt = 0; attempt < 8; attempt++) {
    canvas.width = width
    canvas.height = height
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)

    resultBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
    )

    if (resultBlob && resultBlob.size <= maxBytes) {
      return resultBlob
    }

    if (quality > 0.35) {
      quality -= 0.15
    } else {
      width = Math.round(width * 0.75)
      height = Math.round(height * 0.75)
    }
  }

  if (!resultBlob) throw new Error('ไม่สามารถแปลงไฟล์รูปภาพได้')
  return resultBlob
}

interface ToastState {
  message: string
  type: 'success' | 'error'
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authSubmitting, setAuthSubmitting] = useState(false)

  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState<ToastState | null>(null)

  // Modal state for Create / Edit
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingStudent, setEditingStudent] = useState<Student | null>(null)
  const [sidInput, setSidInput] = useState('')
  const [sname, setSname] = useState('')
  const [phone, setPhone] = useState('')
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageBlob, setImageBlob] = useState<Blob | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Modal state for Delete confirmation
  const [deletingStudent, setDeletingStudent] = useState<Student | null>(null)

  // Modal state for Print ID Card
  const [printingStudent, setPrintingStudent] = useState<Student | null>(null)

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchStudents = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('student')
      .select('*')
      .order('sid', { ascending: true })

    if (error) {
      showToast(`โหลดข้อมูลไม่สำเร็จ: ${error.message}`, 'error')
    } else {
      setStudents(data ?? [])
    }
    setLoading(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setAuthLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) {
      fetchStudents()
    } else {
      setStudents([])
    }
  }, [session])

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAuthSubmitting(true)

    if (authMode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        showToast(`เข้าสู่ระบบไม่สำเร็จ: ${error.message}`, 'error')
      } else {
        showToast('เข้าสู่ระบบเรียบร้อยแล้ว')
      }
    } else {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) {
        showToast(`สมัครสมาชิกไม่สำเร็จ: ${error.message}`, 'error')
      } else {
        showToast('สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลหรือเข้าสู่ระบบ')
        setAuthMode('login')
      }
    }

    setAuthSubmitting(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    showToast('ออกจากระบบแล้ว')
  }

  const openCreateModal = () => {
    setEditingStudent(null)
    setSidInput('')
    setSname('')
    setPhone('')
    setImagePreview(null)
    setImageBlob(null)
    setIsFormOpen(true)
  }

  const openEditModal = (student: Student) => {
    setEditingStudent(student)
    setSidInput(String(student.sid))
    setSname(student.sname)
    setPhone(student.phone)
    setImagePreview(student.image ?? null)
    setImageBlob(null)
    setIsFormOpen(true)
  }

  const handleImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      showToast('กรุณาเลือกไฟล์รูปภาพเท่านั้น', 'error')
      return
    }

    try {
      const compressed = await compressImageToBlob(file)
      setImageBlob(compressed)
      setImagePreview(URL.createObjectURL(compressed))
      showToast('เตรียมรูปภาพเรียบร้อยแล้ว (ไม่เกิน 800KB)')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการประมวลผลรูปภาพ', 'error')
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = sname.trim()
    const trimmedPhone = phone.trim()

    if (!trimmedName || !trimmedPhone) {
      showToast('กรุณากรอกชื่อ-นามสกุล และเบอร์โทรศัพท์ให้ครบถ้วน', 'error')
      return
    }

    setSubmitting(true)

    let finalImageUrl: string | null = imagePreview

    if (imageBlob) {
      const targetSid = editingStudent ? editingStudent.sid : sidInput.trim()
      const filePath = `${targetSid}-${Date.now()}.jpg`
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, imageBlob, { contentType: 'image/jpeg', upsert: true })

      if (uploadError) {
        showToast(`อัปโหลดรูปภาพไม่สำเร็จ: ${uploadError.message}`, 'error')
        setSubmitting(false)
        return
      }

      const { data: publicUrlData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(filePath)
      finalImageUrl = publicUrlData.publicUrl
    }

    if (editingStudent) {
      const { error } = await supabase
        .from('student')
        .update({ sname: trimmedName, phone: trimmedPhone, image: finalImageUrl })
        .eq('sid', editingStudent.sid)

      if (error) {
        showToast(`แก้ไขข้อมูลไม่สำเร็จ: ${error.message}`, 'error')
      } else {
        showToast('แก้ไขข้อมูลนักเรียนเรียบร้อยแล้ว')
        setIsFormOpen(false)
        await fetchStudents()
      }
    } else {
      const trimmedSid = sidInput.trim()
      if (!/^\d{11}$/.test(trimmedSid)) {
        showToast('กรุณากรอกรหัสนักเรียนเป็นตัวเลข 11 หลัก (เช่น 69319010001)', 'error')
        setSubmitting(false)
        return
      }

      const { error } = await supabase
        .from('student')
        .insert([{ sid: Number(trimmedSid), sname: trimmedName, phone: trimmedPhone, image: finalImageUrl }])

      if (error) {
        showToast(`เพิ่มข้อมูลไม่สำเร็จ: ${error.message}`, 'error')
      } else {
        showToast('เพิ่มนักเรียนใหม่เรียบร้อยแล้ว')
        setIsFormOpen(false)
        await fetchStudents()
      }
    }

    setSubmitting(false)
  }

  const handleDelete = async () => {
    if (!deletingStudent) return
    setSubmitting(true)

    const { error } = await supabase
      .from('student')
      .delete()
      .eq('sid', deletingStudent.sid)

    if (error) {
      showToast(`ลบข้อมูลไม่สำเร็จ: ${error.message}`, 'error')
    } else {
      showToast(`ลบข้อมูล "${deletingStudent.sname}" เรียบร้อยแล้ว`)
      setDeletingStudent(null)
      await fetchStudents()
    }

    setSubmitting(false)
  }

  const filteredStudents = students.filter((item) => {
    const q = search.toLowerCase().trim()
    if (!q) return true
    return (
      item.sname.toLowerCase().includes(q) ||
      item.phone.toLowerCase().includes(q) ||
      String(item.sid).includes(q)
    )
  })

  const formatDate = (iso: string) => {
    if (!iso) return '-'
    return new Date(iso).toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  }

  if (authLoading) {
    return (
      <div className="auth-wrapper">
        <p>กำลังตรวจสอบสถานะการเข้าสู่ระบบ...</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <h1>{authMode === 'login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</h1>
          <p>ระบบจัดการข้อมูลนักเรียน (วิทยาลัย เทคนิคระยอง)</p>
          <form onSubmit={handleAuthSubmit}>
            <div className="form-group">
              <label htmlFor="email">อีเมล</label>
              <input
                id="email"
                type="email"
                className="form-control"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="password">รหัสผ่าน</label>
              <input
                id="password"
                type="password"
                className="form-control"
                placeholder="อย่างน้อย 6 ตัวอักษร"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '0.5rem' }}
              disabled={authSubmitting}
            >
              {authSubmitting
                ? 'กำลังดำเนินการ...'
                : authMode === 'login'
                ? 'เข้าสู่ระบบ'
                : 'สมัครสมาชิก'}
            </button>
          </form>
          <div className="auth-switch">
            {authMode === 'login' ? 'ยังไม่มีบัญชี?' : 'มีบัญชีอยู่แล้ว?'}
            <button
              type="button"
              onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
            >
              {authMode === 'login' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}
            </button>
          </div>
        </div>
        {toast && (
          <div className={`toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}>
            {toast.message}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="container">
      <header className="header">
        <div className="header-title">
          <h1>ระบบจัดการข้อมูลนักเรียน</h1>
          <p>เชื่อมต่อกับ Supabase (ตาราง public.student)</p>
        </div>
        <div className="header-actions">
          <span className="user-badge">{session.user.email}</span>
          <button className="btn btn-primary" onClick={openCreateModal}>
            + เพิ่มนักเรียน
          </button>
          <button className="btn btn-secondary" onClick={handleLogout}>
            ออกจากระบบ
          </button>
        </div>
      </header>

      <div className="toolbar">
        <div className="search-box">
          <input
            type="text"
            className="search-input"
            placeholder="ค้นหาด้วยรหัส, ชื่อ-นามสกุล หรือเบอร์โทรศัพท์..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button className="btn btn-secondary" onClick={fetchStudents} disabled={loading}>
          รีเฟรช
        </button>
      </div>

      <div className="card">
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>รูปภาพ</th>
                <th>รหัส (sid)</th>
                <th>ชื่อ-นามสกุล</th>
                <th>เบอร์โทรศัพท์</th>
                <th>วันที่สร้าง</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    กำลังโหลดข้อมูล...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    ไม่พบข้อมูลนักเรียน
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr key={student.sid}>
                    <td>
                      {student.image ? (
                        <img src={student.image} alt={student.sname} className="avatar-thumb" />
                      ) : (
                        <div className="avatar-placeholder">ไม่มี</div>
                      )}
                    </td>
                    <td>{student.sid}</td>
                    <td>{student.sname}</td>
                    <td>{student.phone}</td>
                    <td>{formatDate(student.created_at)}</td>
                    <td>
                      <div className="actions-cell">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditModal(student)}
                        >
                          แก้ไข
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => setDeletingStudent(student)}
                        >
                          ลบ
                        </button>
                        <button
                          className="btn btn-print btn-sm"
                          onClick={() => setPrintingStudent(student)}
                          title="พิมพ์บัตรนักเรียน"
                          aria-label="พิมพ์บัตรนักเรียน"
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="6 9 6 2 18 2 18 9" />
                            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                            <rect x="6" y="14" width="12" height="8" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div className="modal-backdrop" onClick={() => !submitting && setIsFormOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingStudent ? 'แก้ไขข้อมูลนักเรียน' : 'เพิ่มนักเรียนใหม่'}</h2>
              <button
                className="modal-close"
                onClick={() => !submitting && setIsFormOpen(false)}
                aria-label="ปิด"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="sid">รหัสนักเรียน (11 หลัก)</label>
                <input
                  id="sid"
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  className="form-control"
                  placeholder="เช่น 69319010001"
                  value={sidInput}
                  onChange={(e) => setSidInput(e.target.value.replace(/\D/g, ''))}
                  disabled={Boolean(editingStudent)}
                  required
                  autoFocus={!editingStudent}
                />
              </div>
              <div className="form-group">
                <label htmlFor="sname">ชื่อ-นามสกุล</label>
                <input
                  id="sname"
                  type="text"
                  className="form-control"
                  placeholder="เช่น นายสมชาย ใจดี"
                  value={sname}
                  onChange={(e) => setSname(e.target.value)}
                  required
                  autoFocus={Boolean(editingStudent)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="phone">เบอร์โทรศัพท์</label>
                <input
                  id="phone"
                  type="tel"
                  className="form-control"
                  placeholder="เช่น 0812345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="image">รูปภาพนักเรียน (ย่ออัตโนมัติไม่เกิน 800KB)</label>
                <input
                  id="image"
                  type="file"
                  accept="image/*"
                  className="form-control"
                  onChange={handleImageChange}
                />
                {imagePreview && (
                  <div className="image-preview-box">
                    <img src={imagePreview} alt="ตัวอย่างรูปภาพ" />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setImagePreview(null)
                        setImageBlob(null)
                      }}
                    >
                      ลบรูปภาพ
                    </button>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsFormOpen(false)}
                  disabled={submitting}
                >
                  ยกเลิก
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'กำลังบันทึก...' : 'บันทึก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingStudent && (
        <div className="modal-backdrop" onClick={() => !submitting && setDeletingStudent(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>ยืนยันการลบข้อมูล</h2>
              <button
                className="modal-close"
                onClick={() => !submitting && setDeletingStudent(null)}
                aria-label="ปิด"
              >
                &times;
              </button>
            </div>
            <p>
              คุณต้องการลบข้อมูลของ <strong>{deletingStudent.sname}</strong> (รหัส {deletingStudent.sid}) ใช่หรือไม่?
            </p>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeletingStudent(null)}
                disabled={submitting}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDelete}
                disabled={submitting}
              >
                {submitting ? 'กำลังลบ...' : 'ยืนยันการลบ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print ID Card Modal */}
      {printingStudent && (
        <div className="modal-backdrop" onClick={() => setPrintingStudent(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>ตัวอย่างบัตรนักเรียน (ขนาดบัตร ATM)</h2>
              <button
                className="modal-close"
                onClick={() => setPrintingStudent(null)}
                aria-label="ปิด"
              >
                &times;
              </button>
            </div>
            <div className="id-card-preview-wrap">
              <div className="student-id-card">
                <div className="id-card-header">วิทยาลัย เทคนิคระยอง</div>
                <div className="id-card-body">
                  {printingStudent.image ? (
                    <img
                      src={printingStudent.image}
                      alt={printingStudent.sname}
                      className="id-card-photo"
                    />
                  ) : (
                    <div className="id-card-photo">ไม่มีรูป</div>
                  )}
                  <div className="id-card-info">
                    <div className="id-card-row">
                      <span className="id-card-label">รหัสนักเรียน</span>
                      <span className="id-card-value">{printingStudent.sid}</span>
                    </div>
                    <div className="id-card-row">
                      <span className="id-card-label">ชื่อ-สกุล</span>
                      <span className="id-card-value">{printingStudent.sname}</span>
                    </div>
                    <div className="id-card-row">
                      <span className="id-card-label">เบอร์โทร</span>
                      <span className="id-card-value">{printingStudent.phone}</span>
                    </div>
                  </div>
                </div>
                <div className="id-card-footer" />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPrintingStudent(null)}
              >
                ปิด
              </button>
              <button
                type="button"
                className="btn btn-print"
                onClick={() => window.print()}
              >
                พิมพ์บัตรนักเรียน
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}>
          {toast.message}
        </div>
      )}
    </div>
  )
}

export default App
