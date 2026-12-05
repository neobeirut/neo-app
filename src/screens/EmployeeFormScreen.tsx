import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { ArrowLeft, Save, Loader2, Users, Trash2, AlertTriangle, Eye, EyeOff } from 'lucide-react';
import { encryptAES, decryptAES, getStoredDecryptionKey, ENCRYPTION_ENABLED } from '../utils/cryptoHelper';
export default function EmployeeFormScreen({ user }: { user?: any }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(id);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Form State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [branch, setBranch] = useState(user?.branch || '');
  const [department, setDepartment] = useState('');
  const [subDepartment, setSubDepartment] = useState('');
  const [position, setPosition] = useState('');
  const [basicSalary, setBasicSalary] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [transportation, setTransportation] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [activeStatus, setActiveStatus] = useState('Active');
  const [dateStarted, setDateStarted] = useState('');
  const [pictureUrl, setPictureUrl] = useState('');
  const [idUrl, setIdUrl] = useState('');
  const [proofResidenceUrl, setProofResidenceUrl] = useState('');
  const [criminalUrl, setCriminalUrl] = useState('');
  const [ketabTaeenUrl, setKetabTaeenUrl] = useState('');
  const [dischargeUrl, setDischargeUrl] = useState('');
  const [resignationLetterUrl, setResignationLetterUrl] = useState('');
  const [isAppUser, setIsAppUser] = useState(false);
  const [productionAccess, setProductionAccess] = useState(false);
  const [salaryType, setSalaryType] = useState('Monthly');
  const [hourlyRate, setHourlyRate] = useState('');
  const [appUserId, setAppUserId] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [webPassword, setWebPassword] = useState('');
  const [showWebPassword, setShowWebPassword] = useState(false);
  const [role, setRole] = useState('User');
  const [assignedConcept, setAssignedConcept] = useState('NEO');
  const [canSwitchConcepts, setCanSwitchConcepts] = useState(false);
  const [isPayrollEligible, setIsPayrollEligible] = useState(true);
  const [trackAttendance, setTrackAttendance] = useState(true);
  const [shiftManagement, setShiftManagement] = useState(true);
  const [isTipsEligible, setIsTipsEligible] = useState(true);

  // Reference Data
  const [allDepartments, setAllDepartments] = useState<any[]>([]);
  const [allSubDepartments, setAllSubDepartments] = useState<any[]>([]);
  const [allBranches, setAllBranches] = useState<any[]>([]);
  const [isAddingSubDept, setIsAddingSubDept] = useState(false);
  const [newSubDeptName, setNewSubDeptName] = useState('');

  // Upload State
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);

  useEffect(() => {
    fetchInitialData();
  }, [id]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string) => void, fieldName: string) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    
    setUploadingDoc(fieldName);
    const res = await api.uploadHrDocument(file);
    if (res.success && res.path) {
      setter(res.path);
    } else {
      alert(res.error || 'Upload failed. Ensure the hr_docs bucket exists in Supabase.');
    }
    setUploadingDoc(null);
  };

  const handleViewFile = async (path: string) => {
    const res = await api.getHrSignedUrl(path);
    if (res.success && res.url) {
      window.open(res.url, '_blank');
    } else {
      alert(res.error || 'Failed to open file. Ensure the hr_docs bucket exists.');
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const [deptRes, branchRes, subDeptRes] = await Promise.all([
        api.getStaffDepartments(),
        api.getBranchesList(),
        api.getStaffSections()
      ]);
      if (deptRes.success && deptRes.data && deptRes.data.length > 0) {
        setAllDepartments(deptRes.data);
      } else {
        const fallbackDepts = await api.getDepartmentsList();
        if (fallbackDepts.success) setAllDepartments(fallbackDepts.data || []);
      }
      if (branchRes.success && branchRes.data) setAllBranches(branchRes.data);
      if (subDeptRes.success && subDeptRes.data) setAllSubDepartments(subDeptRes.data);

      if (isEditing && id) {
        const empRes = await api.getEmployeeById(id);
        if (empRes.success && empRes.data) {
          const emp = empRes.data;
          setFirstName(emp.first_name || '');
          setLastName(emp.last_name || '');
          setBranch(emp.branch || '');
          setDepartment(emp.department || '');
          setSubDepartment(emp.sub_department || '');
          setPosition(emp.position || '');
          setPaymentMethod(emp.payment_method || 'Cash');
          setActiveStatus(emp.status || 'Active');
          setDateStarted(emp.date_started || '');
          setPictureUrl(emp.picture_url || '');
          setIdUrl(emp.id_url || '');
          setProofResidenceUrl(emp.proof_residence_url || '');
          setCriminalUrl(emp.criminal_url || '');
          setKetabTaeenUrl(emp.ketab_taeen_url || '');
          setDischargeUrl(emp.discharge_url || '');
          setResignationLetterUrl(emp.resignation_letter_url || '');
          setIsAppUser(emp.is_app_user || false);
          setProductionAccess(emp.production_access || false);
          setSalaryType(emp.salary_type || 'Monthly');
          setHourlyRate(emp.hourly_rate?.toString() || '');
          setIsPayrollEligible(emp.is_payroll_eligible !== false);
          setTrackAttendance(emp.track_attendance !== false);
          setShiftManagement(emp.shift_management !== false);
          setIsTipsEligible(emp.is_tips_eligible !== false);
          setAppUserId(emp.app_user_id || null);

          if (emp.app_user_id) {
            const userRes = await api.getUserById(emp.app_user_id);
            if (userRes.success && userRes.data) {
              setPin(userRes.data.pin || '');
              setEmail(userRes.data.email || '');
              setRole(userRes.data.role || 'User');
              setAssignedConcept(userRes.data.concept || 'NEO');
              setCanSwitchConcepts(Boolean(userRes.data.can_switch_concepts));
            }
          }

          const savedKey = getStoredDecryptionKey(user);
          let loaded = false;

          if (ENCRYPTION_ENABLED && emp.secure_payload) {
            try {
              const rawJSON = decryptAES(emp.secure_payload, savedKey);
              if (rawJSON) {
                const decrypted = JSON.parse(rawJSON);
                setBasicSalary(decrypted.salary?.toString() || '');
                setPhone(decrypted.phone || '');
                setEmergencyContact(decrypted.emergency_contact || '');
                setBankAccount(decrypted.bank_account || '');
                setTransportation(decrypted.transportation?.toString() || '');
                loaded = true;
              }
            } catch (e) {
              console.error(e);
            }
          }

          if (!loaded) {
            if (emp.secure_payload && emp.salary == null && !emp.phone) {
              try {
                const rawJSON = decryptAES(emp.secure_payload, savedKey);
                if (rawJSON) {
                  const decrypted = JSON.parse(rawJSON);
                  setBasicSalary(decrypted.salary?.toString() || '');
                  setPhone(decrypted.phone || '');
                  setEmergencyContact(decrypted.emergency_contact || '');
                  setBankAccount(decrypted.bank_account || '');
                  setTransportation(decrypted.transportation?.toString() || '');
                  loaded = true;
                }
              } catch (e) {}
            }
            if (!loaded) {
              setBasicSalary(emp.salary?.toString() || '');
              setPhone(emp.phone || '');
              setEmergencyContact(emp.emergency_contact || '');
              setBankAccount(emp.bank_account || '');
              setTransportation(emp.transportation?.toString() || '');
            }
          }
        }
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const handleCreateSubDept = async () => {
    if (!newSubDeptName.trim() || !department) {
      alert('Please select a Department first and enter a Sub-Department name.');
      return;
    }
    const res = await api.saveStaffSection({
      department_name: department,
      name: newSubDeptName.trim()
    });
    if (res.success) {
      const updated = await api.getStaffSections();
      if (updated.success && updated.data) {
        setAllSubDepartments(updated.data);
      }
      setSubDepartment(newSubDeptName.trim());
      setNewSubDeptName('');
      setIsAddingSubDept(false);
    } else {
      alert(res.error || 'Failed to create sub-department section.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName || !lastName || !branch) {
      alert('First Name, Last Name, and Branch are required.');
      return;
    }

    if (isAppUser && !pin) {
      alert('Mobile PIN is required when App User Access is enabled.');
      return;
    }

    if (isAppUser && (role === 'Admin' || role === 'Manager')) {
      if (!email.trim()) {
        alert('Login Email is required for Admin and Manager Web Portal access.');
        return;
      }
      if (!isEditing && (!webPassword || webPassword.trim().length < 6)) {
        alert('Web Portal Password must be at least 6 characters for new Admin/Manager accounts.');
        return;
      }
      if (webPassword && webPassword.trim().length < 6) {
        alert('Web Portal Password must be at least 6 characters.');
        return;
      }
    }

    const savedKey = getStoredDecryptionKey(user);
    setSaving(true);

    let resolvedAppUserId = appUserId;

    if (isAppUser) {
      const combinedDepts = Array.from(new Set([department, subDepartment].filter(Boolean))).join(', ') || 'All';
      const userPayload: any = {
        name: `${firstName} ${lastName}`.trim(),
        pin: pin.trim(),
        role: role,
        branch: branch,
        concept: assignedConcept,
        can_switch_concepts: canSwitchConcepts || role === 'Admin' || role === 'Manager' || assignedConcept === 'ALL',
        departments: combinedDepts,
        production_access: productionAccess,
        email: email.trim() || null,
        restaurant_id: user?.restaurant_id || null
      };

      if (resolvedAppUserId) {
        userPayload.id = resolvedAppUserId;
      }

      const userRes = await api.saveUser(userPayload);
      if (!userRes.success) {
        setSaving(false);
        let errMsg = userRes.error || 'Failed to save login credentials.';
        if (errMsg.includes('users_pin_resto_idx') || (errMsg.includes('duplicate key') && errMsg.includes('pin'))) {
          errMsg = 'This Mobile PIN is already in use. Please choose a different PIN.';
        } else if (errMsg.includes('users_email_key') || (errMsg.includes('duplicate key') && errMsg.includes('email'))) {
          errMsg = 'This email address is already in use. Please choose a different email.';
        }
        alert(errMsg);
        return;
      }

      if (userRes.data?.id) {
        resolvedAppUserId = userRes.data.id;
      }

      // Sync Web Portal password to Supabase Auth if provided
      if ((role === 'Admin' || role === 'Manager') && webPassword.trim() && resolvedAppUserId && email.trim()) {
        const passRes = await api.setUserPortalCredentials(
          resolvedAppUserId,
          email.trim().toLowerCase(),
          webPassword.trim()
        );
        if (!passRes.success) {
          console.warn('Warning: Web portal password update failed:', passRes.error);
        }
      }
    } else {
      if (resolvedAppUserId) {
        await api.deleteUser(resolvedAppUserId);
        resolvedAppUserId = null;
      }
    }

    let securePayloadText: string | null = null;
    if (ENCRYPTION_ENABLED) {
      const sensitiveData = {
        salary: basicSalary ? Number(basicSalary) : null,
        transportation: transportation ? Number(transportation) : null,
        phone: phone || '',
        emergency_contact: emergencyContact || '',
        bank_account: bankAccount || ''
      };
      securePayloadText = encryptAES(JSON.stringify(sensitiveData), savedKey);
    }

    const payload = {
      employee_id: isEditing ? id : undefined,
      first_name: firstName,
      last_name: lastName,
      branch,
      department,
      sub_department: subDepartment,
      position,
      status: activeStatus,
      payment_method: paymentMethod,
      date_started: dateStarted || new Date().toISOString().split('T')[0],
      picture_url: pictureUrl,
      id_url: idUrl,
      proof_residence_url: proofResidenceUrl,
      criminal_url: criminalUrl,
      ketab_taeen_url: ketabTaeenUrl,
      discharge_url: dischargeUrl,
      resignation_letter_url: resignationLetterUrl,
      is_app_user: isAppUser,
      app_user_id: resolvedAppUserId,
      production_access: productionAccess,
      salary_type: salaryType,
      hourly_rate: salaryType === 'Hourly' ? (hourlyRate ? Number(hourlyRate) : 0) : 0,
      is_payroll_eligible: isPayrollEligible,
      track_attendance: trackAttendance,
      shift_management: shiftManagement,
      is_tips_eligible: isTipsEligible,
      secure_payload: securePayloadText,
      salary: ENCRYPTION_ENABLED ? null : (basicSalary ? Number(basicSalary) : null),
      transportation: ENCRYPTION_ENABLED ? null : (transportation ? Number(transportation) : null),
      phone: ENCRYPTION_ENABLED ? '' : (phone || ''),
      emergency_contact: ENCRYPTION_ENABLED ? '' : (emergencyContact || ''),
      bank_account: ENCRYPTION_ENABLED ? '' : (bankAccount || '')
    };

    const res = await api.saveEmployee(payload);
    setSaving(false);
    if (res.success) {
      navigate('/employees');
    } else {
      alert(res.error || 'Failed to save employee.');
    }
  };

  const handleDelete = async () => {
    if (deleteConfirmText !== 'DELETE') {
      alert('Please type DELETE to confirm.');
      return;
    }
    
    setDeleting(true);
    let resolvedAppUserId = appUserId;
    
    // Also use the name for user_name in activity logs
    const fullName = `${firstName} ${lastName}`.trim();

    const res = await api.hardDeleteEmployee(id as string, resolvedAppUserId, fullName);
    setDeleting(false);
    
    if (res.success) {
      setShowDeleteModal(false);
      navigate('/employees');
    } else {
      alert(res.error || 'Failed to delete employee.');
    }
  };

  if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}><Loader2 className="spin" /></div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', paddingBottom: '40px', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button onClick={() => navigate('/employees')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '8px', borderRadius: '50%', backgroundColor: 'var(--background)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#111827', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Users size={28} style={{ color: 'var(--primary)' }} /> {isEditing ? 'Edit Employee' : 'New Employee'}
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: '4px 0 0 0', fontSize: '14px' }}>
              {isEditing ? 'Update profile details, position, and uploaded documents.' : 'Register a new employee profile and document records.'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          {isEditing && (
            <button 
              onClick={(e) => { e.preventDefault(); setShowDeleteModal(true); }}
              disabled={saving || deleting}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', backgroundColor: 'transparent', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer' }}
            >
              <Trash2 size={18} />
              Delete Employee
            </button>
          )}
          <button 
            onClick={handleSave}
            disabled={saving || deleting}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px', backgroundColor: 'var(--primary)', color: 'white', border: 'none', borderRadius: 'var(--radius)', fontWeight: 600, cursor: 'pointer' }}
          >
            {saving ? <Loader2 size={20} className="spin" /> : <Save size={20} />}
            Save Employee
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        
        {/* App Access Panel */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div style={{ padding: '16px', backgroundColor: '#e9f5e9', borderRadius: 'var(--radius)', border: '1px solid #c8e6c9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 600, color: '#2e7d32' }}>App User Access</div>
              <div style={{ fontSize: '12px', color: '#4caf50' }}>Allows login to the mobile app.</div>
            </div>
            <input type="checkbox" checked={isAppUser} onChange={e => setIsAppUser(e.target.checked)} style={{ width: '20px', height: '20px' }} />
          </div>

          <div style={{ padding: '16px', backgroundColor: '#e3f2fd', borderRadius: 'var(--radius)', border: '1px solid #b6d4fe', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 600, color: '#0d6efd' }}>Production Access</div>
              <div style={{ fontSize: '12px', color: '#0a58ca' }}>Can view protected recipes.</div>
            </div>
            <input type="checkbox" checked={productionAccess} onChange={e => setProductionAccess(e.target.checked)} style={{ width: '20px', height: '20px' }} />
          </div>
        </div>

        {isAppUser && (
          <div style={{ backgroundColor: '#f8fafc', padding: '20px', borderRadius: 'var(--radius)', border: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div style={{ gridColumn: '1 / -1', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px', marginBottom: '4px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#334155', margin: 0 }}>App Login Credentials</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '4px 0 0 0' }}>Provide user login credentials for Mobile App (PIN) and Web Admin Portal (Email & Password).</p>
            </div>
            <div>
              <label style={labelStyle}>Mobile Login PIN *</label>
              <input 
                type="text" 
                maxLength={6} 
                placeholder="4-6 digits" 
                style={inputStyle} 
                value={pin} 
                onChange={e => setPin(e.target.value.replace(/\D/g, ''))} 
                required 
              />
            </div>
            <div>
              <label style={labelStyle}>User Role *</label>
              <select style={inputStyle} value={role} onChange={e => setRole(e.target.value)} required>
                <optgroup label="FLOW POS Roles">
                  <option value="Waiter">Waiter (POS Table Service & Ordering)</option>
                  <option value="Runner">Runner (POS Floor & Order Delivery)</option>
                  <option value="Cashier">Cashier (POS Payments & Settlement)</option>
                  <option value="Floor Supervisor">Floor Supervisor (POS Floor Operations & Authorizations)</option>
                  <option value="Manager">Manager (Full POS Management & Web Admin)</option>
                  <option value="Admin">Admin (Full System Administrator & Web Admin)</option>
                </optgroup>
                <optgroup label="General">
                  <option value="User">User (Mobile App / General Staff)</option>
                </optgroup>
              </select>
              <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                Governs terminal permissions. (e.g. Waiters can order & print bills, but cannot settle without supervisor approval).
              </p>
            </div>
            <div>
              <label style={labelStyle}>Assigned Concept POS *</label>
              <select 
                style={inputStyle} 
                value={assignedConcept} 
                onChange={e => {
                  setAssignedConcept(e.target.value);
                  if (e.target.value === 'ALL') setCanSwitchConcepts(true);
                }}
              >
                <option value="NEO">NÉO (Restaurant, Café & Bakery)</option>
                <option value="OVRLOAD">OVRLOAD (Loaded Wraps & Delivery)</option>
                <option value="WICKD">WICKD (Cinnamon-Roll Delivery Brand)</option>
                <option value="ALL">All Concepts (Multi-Concept Manager)</option>
              </select>
              <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                When this cashier logs into the POS terminal, it automatically opens this concept's dedicated POS with its specific menu.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '24px' }}>
              <input 
                type="checkbox" 
                id="canSwitchConceptsToggle"
                checked={canSwitchConcepts || role === 'Admin' || role === 'Manager' || assignedConcept === 'ALL'} 
                disabled={role === 'Admin' || role === 'Manager' || assignedConcept === 'ALL'}
                onChange={e => setCanSwitchConcepts(e.target.checked)} 
                style={{ width: '18px', height: '18px', cursor: 'pointer' }} 
              />
              <label htmlFor="canSwitchConceptsToggle" style={{ fontSize: '12px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                Allow Switching Concepts (Manager / Admin)
              </label>
            </div>
            <div>
              <label style={labelStyle}>
                Login Email {(role === 'Admin' || role === 'Manager') ? '*' : '(Optional)'}
              </label>
              <input 
                type="email" 
                placeholder="email@example.com" 
                style={inputStyle} 
                value={email} 
                onChange={e => setEmail(e.target.value)} 
                required={role === 'Admin' || role === 'Manager'}
              />
            </div>
            {(role === 'Admin' || role === 'Manager') && (
              <div>
                <label style={labelStyle}>
                  Web Portal Password {isEditing ? '(Leave blank to keep unchanged)' : '*'}
                </label>
                <div style={{ position: 'relative' }}>
                  <input 
                    type={showWebPassword ? 'text' : 'password'} 
                    minLength={6}
                    placeholder={isEditing ? '••••••••' : 'Min. 6 characters'} 
                    style={{ ...inputStyle, paddingRight: '36px' }} 
                    value={webPassword} 
                    onChange={e => setWebPassword(e.target.value)} 
                    required={!isEditing}
                  />
                  <button
                    type="button"
                    onClick={() => setShowWebPassword(!showWebPassword)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '9px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)'
                    }}
                  >
                    {showWebPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ backgroundColor: 'var(--surface)', padding: '24px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div style={{ gridColumn: '1 / -1' }}><h3 style={{ fontSize: '16px', marginBottom: '8px' }}>Personal Info</h3></div>
          
          <div>
            <label style={labelStyle}>First Name *</label>
            <input style={inputStyle} value={firstName} onChange={e => setFirstName(e.target.value)} required />
          </div>
          <div>
            <label style={labelStyle}>Last Name *</label>
            <input style={inputStyle} value={lastName} onChange={e => setLastName(e.target.value)} required />
          </div>
          
          <div style={{ gridColumn: '1 / -1', marginTop: '16px' }}><h3 style={{ fontSize: '16px', marginBottom: '8px' }}>Employment Details</h3></div>

          <div>
            <label style={labelStyle}>Branch *</label>
            <select style={inputStyle} value={branch} onChange={e => setBranch(e.target.value)} required>
              <option value="">Select Branch...</option>
              {allBranches.map((b: any) => <option key={b.id || b.name} value={b.name}>{b.name}</option>)}
            </select>
          </div>
          
          <div>
            <label style={labelStyle}>Department</label>
            <select 
              style={inputStyle} 
              value={department} 
              onChange={e => {
                setDepartment(e.target.value);
                setSubDepartment('');
              }}
            >
              <option value="">Select Department...</option>
              {allDepartments.map(d => <option key={d.name} value={d.name}>{d.name}</option>)}
            </select>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>Sub-Department</label>
              {department && !isAddingSubDept && (
                <button 
                  type="button" 
                  onClick={() => setIsAddingSubDept(true)}
                  style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  + Add New
                </button>
              )}
            </div>

            {isAddingSubDept ? (
              <div style={{ display: 'flex', gap: '6px' }}>
                <input 
                  style={{ ...inputStyle, flex: 1, padding: '8px 10px' }} 
                  value={newSubDeptName} 
                  onChange={e => setNewSubDeptName(e.target.value)} 
                  placeholder={`New for ${department}...`} 
                  autoFocus
                />
                <button 
                  type="button" 
                  onClick={handleCreateSubDept} 
                  style={{ padding: '8px 12px', backgroundColor: 'var(--primary)', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}
                >
                  Save
                </button>
                <button 
                  type="button" 
                  onClick={() => { setIsAddingSubDept(false); setNewSubDeptName(''); }} 
                  style={{ padding: '8px 10px', backgroundColor: '#f1f5f9', color: '#64748b', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <select 
                style={inputStyle} 
                value={subDepartment} 
                onChange={e => setSubDepartment(e.target.value)}
                disabled={!department}
              >
                <option value="">{department ? 'Select Sub-Department...' : 'Select Department first...'}</option>
                {allSubDepartments
                  .filter((sd: any) => !department || sd.department_name?.toLowerCase() === department?.toLowerCase())
                  .map((sd: any) => (
                    <option key={sd.id || sd.name} value={sd.name}>{sd.name}</option>
                  ))}
              </select>
            )}
          </div>

          <div>
            <label style={labelStyle}>Position (Job Title)</label>
            <input 
              style={inputStyle} 
              value={position} 
              onChange={e => {
                const val = e.target.value;
                setPosition(val);
                if (role === 'User' || !role) {
                  const lower = val.toLowerCase();
                  if (lower.includes('waiter') || lower.includes('waitress') || lower.includes('server')) setRole('Waiter');
                  else if (lower.includes('runner') || lower.includes('busser')) setRole('Runner');
                  else if (lower.includes('cashier') || lower.includes('cash')) setRole('Cashier');
                  else if (lower.includes('supervisor')) setRole('Floor Supervisor');
                  else if (lower.includes('manager')) setRole('Manager');
                }
              }} 
              placeholder="e.g. Waiter, Head Chef, Cashier" 
            />
            <p style={{ margin: '4px 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
              Official job title for payroll & HR. POS permissions are governed by their <strong>User Role</strong> above.
            </p>
          </div>

           <div>
            <label style={labelStyle}>Salary Type</label>
            <select style={inputStyle} value={salaryType} onChange={e => setSalaryType(e.target.value)}>
              <option value="Monthly">Monthly Salary</option>
              <option value="Hourly">Hourly Rate</option>
            </select>
          </div>

          {salaryType === 'Monthly' ? (
            <div>
              <label style={labelStyle}>Basic Salary ($)</label>
              <input type="number" step="any" style={inputStyle} value={basicSalary} onChange={e => setBasicSalary(e.target.value)} />
            </div>
          ) : (
            <div>
              <label style={labelStyle}>Hourly Rate ($/hr)</label>
              <input type="number" step="0.01" style={inputStyle} value={hourlyRate} onChange={e => setHourlyRate(e.target.value)} />
            </div>
          )}
          
          <div>
            <label style={labelStyle}>Transportation ($)</label>
            <input type="number" step="any" style={inputStyle} value={transportation} onChange={e => setTransportation(e.target.value)} />
          </div>
          
          <div>
            <label style={labelStyle}>Payment Method</label>
            <select style={inputStyle} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
          
          <div>
            <label style={labelStyle}>Bank Account Info</label>
            <input style={inputStyle} value={bankAccount} onChange={e => setBankAccount(e.target.value)} placeholder="IBAN or Account #" />
          </div>

          <div>
            <label style={labelStyle}>Status</label>
            <select style={inputStyle} value={activeStatus} onChange={e => setActiveStatus(e.target.value)}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div style={{ gridColumn: '1 / -1', marginTop: '20px', padding: '16px', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '4px', color: 'var(--text-main)' }}>Policy & System Rules</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 16px 0' }}>Configure whether this employee participates in Payroll, Punch Attendance, Shift Scheduling, and Tips Calculation.</p>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
              <div>
                <label style={labelStyle}>Payroll Eligible</label>
                <select 
                  style={inputStyle} 
                  value={isPayrollEligible ? 'yes' : 'no'} 
                  onChange={e => setIsPayrollEligible(e.target.value === 'yes')}
                >
                  <option value="yes">Yes - Include in Payroll Validation</option>
                  <option value="no">No - Exclude completely from Payroll</option>
                </select>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  If "No", this employee will not appear in Payroll Validation or calculation summaries.
                </div>
              </div>

              <div>
                <label style={labelStyle}>Track Attendance (Punch Clock)</label>
                <select 
                  style={inputStyle} 
                  value={trackAttendance ? 'yes' : 'no'} 
                  onChange={e => setTrackAttendance(e.target.value === 'yes')}
                >
                  <option value="yes">Yes - Require Punch In/Out</option>
                  <option value="no">No - Fixed Salary (No Punch Required)</option>
                </select>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  If "No", employee receives full fixed salary without absence penalties.
                </div>
              </div>

              <div>
                <label style={labelStyle}>Shift Management (Scheduling)</label>
                <select 
                  style={inputStyle} 
                  value={shiftManagement ? 'yes' : 'no'} 
                  onChange={e => setShiftManagement(e.target.value === 'yes')}
                >
                  <option value="yes">Yes - Include in Shift Planning</option>
                  <option value="no">No - Exclude from Shift Planning</option>
                </select>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  If "No", this employee is omitted from the Shift Planning schedule roster.
                </div>
              </div>

              <div>
                <label style={labelStyle}>Tips Calculation</label>
                <select 
                  style={inputStyle} 
                  value={isTipsEligible ? 'yes' : 'no'} 
                  onChange={e => setIsTipsEligible(e.target.value === 'yes')}
                >
                  <option value="yes">Yes - Include in Tips Calculation</option>
                  <option value="no">No - Exclude from Tips Calculation</option>
                </select>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  If "No", this employee will not appear in tips distribution or tip pools.
                </div>
              </div>
            </div>
          </div>

          <div style={{ gridColumn: '1 / -1', marginTop: '16px' }}><h3 style={{ fontSize: '16px', marginBottom: '8px' }}>Contact & Additional Info</h3></div>

          <div>
            <label style={labelStyle}>Phone Number</label>
            <input style={inputStyle} value={phone} onChange={e => setPhone(e.target.value)} />
          </div>
          
          <div>
            <label style={labelStyle}>Emergency Contact</label>
            <input style={inputStyle} value={emergencyContact} onChange={e => setEmergencyContact(e.target.value)} />
          </div>
          
          <div>
            <label style={labelStyle}>Date Started</label>
            <input type="date" style={inputStyle} value={dateStarted} onChange={e => setDateStarted(e.target.value)} />
          </div>
          
          <div></div> {/* Empty div for grid alignment */}

          <div style={{ gridColumn: '1 / -1', marginTop: '16px' }}><h3 style={{ fontSize: '16px', marginBottom: '8px' }}>Documents & HR Files</h3></div>

          <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            {[
              { label: 'Profile Picture', value: pictureUrl, setter: setPictureUrl, key: 'pic' },
              { label: 'ID/Passport', value: idUrl, setter: setIdUrl, key: 'id' },
              { label: 'Proof of Residence', value: proofResidenceUrl, setter: setProofResidenceUrl, key: 'residence' },
              { label: 'Criminal Record', value: criminalUrl, setter: setCriminalUrl, key: 'criminal' },
              { label: 'Ketab Taeen', value: ketabTaeenUrl, setter: setKetabTaeenUrl, key: 'ketab' },
              { label: 'Discharge Form', value: dischargeUrl, setter: setDischargeUrl, key: 'discharge' },
              { label: 'Resignation Letter', value: resignationLetterUrl, setter: setResignationLetterUrl, key: 'resignation' }
            ].map(doc => (
              <div key={doc.key} style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', border: '1px solid var(--border)', borderRadius: '8px', backgroundColor: 'var(--background)' }}>
                <label style={{...labelStyle, marginBottom: 0}}>{doc.label}</label>
                {doc.value ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px', backgroundColor: '#e3f2fd', borderRadius: '4px' }}>
                    <button 
                      type="button" 
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleViewFile(doc.value); }} 
                      style={{ flex: 1, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: '12px', color: '#0d6efd', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', textDecoration: 'underline' }}
                      title={doc.value}
                    >
                      View File
                    </button>
                    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); doc.setter(''); }} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontWeight: 'bold' }}>✕</button>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <input type="file" onChange={(e) => handleFileUpload(e, doc.setter, doc.key)} disabled={uploadingDoc === doc.key} style={{ display: 'block', width: '100%', padding: '6px', fontSize: '12px' }} />
                    {uploadingDoc === doc.key && <span style={{ position: 'absolute', right: '10px', top: '8px', fontSize: '12px', color: 'var(--primary)', fontWeight: 600 }}>Uploading...</span>}
                  </div>
                )}
              </div>
            ))}
          </div>

        </div>

      </form>

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'var(--surface)', padding: '24px', borderRadius: 'var(--radius)', width: '100%', maxWidth: '400px', border: '1px solid var(--border)', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', color: 'var(--danger)' }}>
              <AlertTriangle size={24} />
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Permanent Deletion</h3>
            </div>
            
            <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: '1.5', marginBottom: '16px' }}>
              Are you absolutely sure? This will permanently delete the employee <strong>{firstName} {lastName}</strong>, their user account, activity logs, attendance punches, schedules, payrolls, and all related HR records.
            </p>
            <p style={{ color: 'var(--danger)', fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>
              This action CANNOT be undone.
            </p>
            
            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                Type <strong>DELETE</strong> to confirm
              </label>
              <input 
                type="text" 
                style={inputStyle}
                placeholder="DELETE"
                value={deleteConfirmText}
                onChange={e => setDeleteConfirmText(e.target.value)}
              />
            </div>
            
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button 
                onClick={() => { setShowDeleteModal(false); setDeleteConfirmText(''); }}
                style={{ padding: '8px 16px', backgroundColor: 'transparent', border: '1px solid var(--border)', borderRadius: 'var(--radius)', cursor: 'pointer', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button 
                onClick={handleDelete}
                disabled={deleteConfirmText !== 'DELETE' || deleting}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', backgroundColor: 'var(--danger)', color: 'white', border: 'none', borderRadius: 'var(--radius)', cursor: deleteConfirmText !== 'DELETE' ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: deleteConfirmText !== 'DELETE' ? 0.6 : 1 }}
              >
                {deleting ? <Loader2 size={16} className="spin" /> : <Trash2 size={16} />}
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const labelStyle = { display: 'block', fontSize: '14px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' };
const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '15px', fontFamily: 'inherit' };
