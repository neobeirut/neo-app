import { useState, useEffect, useMemo, useCallback } from 'react';
import { api, DEFAULT_ADMIN_MODULE_PERMISSIONS, DEFAULT_MANAGER_ADMIN_PERMISSIONS } from '../api/client';
import { 
  Loader2, Shield, Search, User, Users, Check, AlertCircle, 
  ShoppingCart, ClipboardList, ChefHat, DollarSign, Trash2, 
  TrendingUp, Briefcase, GraduationCap, Calendar, Lock, Sliders, CheckCircle2,
  Sparkles, CheckSquare, Receipt, FolderOpen, Package, Clock,
  Eye, EyeOff, LayoutGrid, Square, Building2, Store, Newspaper, BookOpen, Target, History, AlertTriangle, Layers,
  ShieldCheck, ArrowRight, Key
} from 'lucide-react';

const DEFAULT_PERMISSIONS = {
  can_access_pos: false,
  can_create_orders: false,
  can_send_orders: false,
  can_receive_orders: false,
  can_edit_all_orders: false,
  can_add_items_to_orders: false,
  can_order_all_departments: false,
  can_create_purchasing: false,
  can_order_purchasing: false,
  can_receive_purchasing: false,
  can_view_menu_manual: false,
  can_manage_menu_manual: false,
  can_manage_tips: false,
  can_manage_checklists: false,
  can_fill_checklists: false,
  can_log_waste: false,
  can_view_waste_report: false,
  can_manage_hr: false,
  can_manage_training: false,
  can_manage_reservations: false,
  can_access_settings: false,
  can_view_schedule: true,
  can_manage_schedules: false,
  can_view_timesheet: true,
  can_view_salary: true,
  can_request_leave: true,
  can_approve_leave: false,
  can_request_shift_swap: true,
  can_approve_shift_swap: false,
  can_submit_missing_punch: true,
  can_approve_missing_punch: false,
  can_view_attendance_reports: false,
  can_manage_branches: false,
  can_manage_wallets: false,
  can_manage_news: false,
  can_manage_daily_cash: false,
  can_view_86: false,
  can_manage_86: false,
  can_view_complaints: false,
  can_manage_complaints: false,
  can_view_upsell: false,
  can_manage_upsell: false,
  can_manage_tasks: false,
  can_view_voids: false,
  can_manage_voids: false,
  can_punch_clock: false,
  can_punch_other_device: false,
  can_view_finance_dashboard: false,
  can_view_signin_logs: false,
  can_view_client_orders: false,
  can_manage_client_orders: false,
  can_view_client_reports: false,
  can_manage_attendance: false,
  can_view_catalog: false,
  can_manage_catalog: false,
  can_view_suppliers: false,
  can_manage_suppliers: false,
  can_view_price_intelligence: false,
  can_manage_price_intelligence: false,
  can_view_inventory: false,
  can_manage_inventory: false,
  can_manage_assessments: false,
  can_evaluate_assessments: false,
  can_view_own_assessment: false,
  allowed_departments: ''
};

const CATEGORIES = [
  {
    id: 'orders',
    title: 'Orders & Fulfillment',
    icon: <ChefHat size={18} style={{ color: 'var(--primary)' }} />,
    permissions: [
      { key: 'can_create_orders', label: 'Create Orders' },
      { key: 'can_send_orders', label: 'Send Orders (Fulfill)' },
      { key: 'can_receive_orders', label: 'Receive Orders' },
      { key: 'can_edit_all_orders', label: 'Edit ALL Orders' },
      { key: 'can_add_items_to_orders', label: 'Add Items while Fulfilling' },
      { key: 'can_order_all_departments', label: 'Order for ALL Departments' },
    ]
  },
  {
    id: 'purchasing',
    title: 'Purchasing Module',
    icon: <ShoppingCart size={18} style={{ color: '#ffc107' }} />,
    permissions: [
      { key: 'can_create_purchasing', label: 'Create Purchasing' },
      { key: 'can_order_purchasing', label: 'Order Purchasing' },
      { key: 'can_receive_purchasing', label: 'Receive Purchasing' },
    ]
  },
  {
    id: 'inventory',
    title: 'Inventory & Catalog',
    icon: <Package size={18} style={{ color: '#0d6efd' }} />,
    permissions: [
      { key: 'can_view_catalog', label: 'View Item Catalog' },
      { key: 'can_manage_catalog', label: 'Manage Item Catalog (Add/Edit/Delete)' },
      { key: 'can_view_inventory', label: 'View Inventory Management & Physical Counts' },
      { key: 'can_manage_inventory', label: 'Manage & Perform Physical Inventory Counts' },
      { key: 'can_view_suppliers', label: 'View Suppliers' },
      { key: 'can_manage_suppliers', label: 'Manage Suppliers (Add/Edit/Delete)' },
      { key: 'can_view_price_intelligence', label: 'View Supplier Price Intelligence' },
      { key: 'can_manage_price_intelligence', label: 'Manage Price Intelligence Settings' }
    ]
  },
  {
    id: 'checklists',
    title: 'Daily Checklists & Tasks',
    icon: <ClipboardList size={18} style={{ color: '#28a745' }} />,
    permissions: [
      { key: 'can_manage_checklists', label: 'Manage Checklists (SOPs)' },
      { key: 'can_fill_checklists', label: 'Fill Checklists (SOPs)' },
      { key: 'can_manage_tasks', label: 'Manage & Assign Tasks' },
    ]
  },
  {
    id: 'menu',
    title: 'Kitchen & Menu',
    icon: <ChefHat size={18} style={{ color: '#fd7e14' }} />,
    permissions: [
      { key: 'can_view_menu_manual', label: 'View Menu Manual' },
      { key: 'can_manage_menu_manual', label: 'Manage Menu Manual & Recipes (Add/Edit/Delete)' },
      { key: 'can_view_86', label: 'View 86 Items' },
      { key: 'can_manage_86', label: 'Manage 86 Items' },
    ]
  },
  {
    id: 'tips',
    title: 'Tips Management',
    icon: <DollarSign size={18} style={{ color: '#20c997' }} />,
    permissions: [
      { key: 'can_manage_tips', label: 'Manage Tips' },
    ]
  },
  {
    id: 'waste',
    title: 'Waste Module',
    icon: <Trash2 size={18} style={{ color: '#dc3545' }} />,
    permissions: [
      { key: 'can_log_waste', label: 'Log Waste' },
      { key: 'can_view_waste_report', label: 'View Waste Report' },
    ]
  },
  {
    id: 'daily_cash',
    title: 'Daily Cash & Finance',
    icon: <TrendingUp size={18} style={{ color: '#17a2b8' }} />,
    permissions: [
      { key: 'can_manage_daily_cash', label: 'Manage Daily Cash' },
      { key: 'can_view_finance_dashboard', label: 'View Finance Dashboard' },
    ]
  },
  {
    id: 'hr',
    title: 'Payroll & HR',
    icon: <Briefcase size={18} style={{ color: '#6f42c1' }} />,
    permissions: [
      { key: 'can_manage_hr', label: 'Manage Payroll & Salaries' },
      { key: 'can_manage_assessments', label: 'Manage Assessment Templates & Settings' },
      { key: 'can_evaluate_assessments', label: 'Conduct & Score Employee Assessments' },
      { key: 'can_view_own_assessment', label: 'View Own Assessment Feedback' },
    ]
  },
  {
    id: 'attendance',
    title: 'Attendance & Timesheets Matrix',
    icon: <Clock size={18} style={{ color: '#007bff' }} />,
    permissions: [
      { key: 'can_punch_clock', label: 'Punch Clock (In / Out / Break)' },
      { key: 'can_punch_other_device', label: 'Can Punch from Other than his Phone (e.g. Tablet)' },
      { key: 'can_view_schedule', label: 'View Shift Schedule' },
      { key: 'can_manage_schedules', label: 'Manage Schedules (Builder & Publish)' },
      { key: 'can_view_timesheet', label: 'View Monthly Timesheets' },
      { key: 'can_view_salary', label: 'View Salary & Payslip Preview' },
      { key: 'can_request_leave', label: 'Submit Leave Requests' },
      { key: 'can_approve_leave', label: 'Approve Leave Requests' },
      { key: 'can_request_shift_swap', label: 'Submit Shift Swap Requests' },
      { key: 'can_approve_shift_swap', label: 'Approve Shift Swaps' },
      { key: 'can_submit_missing_punch', label: 'Submit Missing Punch Requests' },
      { key: 'can_approve_missing_punch', label: 'Approve Missing Punches' },
      { key: 'can_view_attendance_reports', label: 'View Live Attendance Hub & Reports' },
      { key: 'can_manage_attendance', label: 'Manage Attendance & Clock Settings' },
    ]
  },
  {
    id: 'training',
    title: 'Training & Procedures',
    icon: <GraduationCap size={18} style={{ color: '#e83e8c' }} />,
    permissions: [
      { key: 'can_manage_training', label: 'Manage SOPs & Training KB' },
    ]
  },
  {
    id: 'reservations',
    title: 'Table Reservations',
    icon: <Calendar size={18} style={{ color: '#6610f2' }} />,
    permissions: [
      { key: 'can_manage_reservations', label: 'Manage Reservations' },
    ]
  },
  {
    id: 'settings',
    title: 'Settings & Admin',
    icon: <Lock size={18} style={{ color: '#343a40' }} />,
    permissions: [
      { key: 'can_access_settings', label: 'Access App Settings' },
      { key: 'can_manage_branches', label: 'Manage Branches & Storage Locations' },
      { key: 'can_manage_wallets', label: 'Manage E-Wallets & Balances' },
      { key: 'can_manage_news', label: 'Manage Restaurant News & Announcements' },
      { key: 'can_view_signin_logs', label: 'View Staff Sign-in / Access Logs' },
    ]
  },
  {
    id: 'complaints',
    title: 'Client Complaints',
    icon: <AlertCircle size={18} style={{ color: '#dc3545' }} />,
    permissions: [
      { key: 'can_view_complaints', label: 'View Complaints' },
      { key: 'can_manage_complaints', label: 'Manage/Edit Complaints' },
    ]
  },
  {
    id: 'upsell',
    title: 'Chef Specials & Upsell',
    icon: <Sparkles size={18} style={{ color: '#e83e8c' }} />,
    permissions: [
      { key: 'can_view_upsell', label: 'View Upselling' },
      { key: 'can_manage_upsell', label: 'Manage/Edit Upselling' },
    ]
  },
  {
    id: 'voids',
    title: 'Void Receipts',
    icon: <Receipt size={18} style={{ color: '#1e5c4f' }} />,
    permissions: [
      { key: 'can_view_voids', label: 'View Void Receipts Logs' },
      { key: 'can_manage_voids', label: 'Submit Void Receipts' }
    ]
  },
  {
    id: 'client_orders',
    title: 'Client Orders',
    icon: <FolderOpen size={18} style={{ color: '#20c997' }} />,
    permissions: [
      { key: 'can_view_client_orders', label: 'View Client Orders' },
      { key: 'can_manage_client_orders', label: 'Create/Edit Client Orders' },
      { key: 'can_view_client_reports', label: 'View Client Orders Reports' }
    ]
  }
];

const GLOBAL_MODULES = [
  {
    key: 'news',
    title: 'Restaurant News',
    desc: 'Notifies all users globally when a new update/article is added.',
    bg: '#eff6ff',
    icon: <Sparkles size={20} style={{ color: '#3b82f6' }} />
  },
  {
    key: 'menu_86',
    title: 'Daily 86 (Missing Items)',
    desc: 'Notifies concern branch users and Admins when 86 items list is updated.',
    bg: '#fef3c7',
    icon: <AlertCircle size={20} style={{ color: '#f59e0b' }} />
  },
  {
    key: 'chef_specials',
    title: 'Chef Specials',
    desc: 'Notifies concern branch users and Admins when specials or upsells are added.',
    bg: '#fdf2f8',
    icon: <ChefHat size={20} style={{ color: '#ec4899' }} />
  },
  {
    key: 'orders',
    title: 'Branch-to-Branch Orders',
    desc: 'Notifies concern departments/branches on order placement, dispatch, and receipt.',
    bg: '#ecfdf5',
    icon: <ClipboardList size={20} style={{ color: '#10b981' }} />
  },
  {
    key: 'client_orders',
    title: 'Client Orders',
    desc: 'Notifies Admins and fulfillment managers when client orders are placed or updated.',
    bg: '#ecfdf5',
    icon: <Briefcase size={20} style={{ color: '#10b981' }} />
  },
  {
    key: 'purchasing',
    title: 'Purchasing Requests',
    desc: 'Notifies Admins and users in the Purchasing department when a request is updated.',
    bg: '#fff7ed',
    icon: <ShoppingCart size={20} style={{ color: '#ea580c' }} />
  },
  {
    key: 'tasks',
    title: 'Tasks',
    desc: 'Notifies employee, branch, or department users of task assignments and completions.',
    bg: '#eff6ff',
    icon: <CheckSquare size={20} style={{ color: '#3b82f6' }} />
  },
  {
    key: 'complaints',
    title: 'Client Complaints',
    desc: 'Notifies concern Branch Managers and Admins immediately on new complaint logs.',
    bg: '#fef2f2',
    icon: <AlertCircle size={20} style={{ color: '#ef4444' }} />
  },
  {
    key: 'inventory',
    title: 'Inventory Counts',
    desc: 'Notifies concern Branch Managers and Admins when inventory count sheets are submitted.',
    bg: '#eef2ff',
    icon: <ClipboardList size={20} style={{ color: '#4f46e5' }} />
  },
  {
    key: 'shift_cash',
    title: 'Daily Cash / Shift Cash',
    desc: 'Notifies concern Branch Managers and Admins when shift cash sheets are submitted.',
    bg: '#f0fdf4',
    icon: <DollarSign size={20} style={{ color: '#16a34a' }} />
  },
  {
    key: 'training',
    title: 'SOPs / Training Docs',
    desc: 'Notifies all users globally when new training content is added.',
    bg: '#faf5ff',
    icon: <GraduationCap size={20} style={{ color: '#9333ea' }} />
  },
  {
    key: 'reservations',
    title: 'Reservations',
    desc: 'Notifies concern Branch Managers and Admins when new reservations are placed.',
    bg: '#f5f3ff',
    icon: <Calendar size={20} style={{ color: '#7c3aed' }} />
  },
  {
    key: 'attendance_punch',
    title: 'Staff Punch In / Out',
    desc: 'Notifies Branch Managers and Admins immediately when employees clock in or clock out.',
    bg: '#ecfdf5',
    icon: <Clock size={20} style={{ color: '#10b981' }} />
  }
];

export interface ModuleDefinition {
  key: string;
  label: string;
  group: 'Operations' | 'Inventory' | 'People' | 'Customers' | 'Analytics' | 'Administration';
  desc: string;
  route: string;
  icon: React.ReactNode;
  isCore?: boolean;
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  // Operations
  {
    key: 'orders',
    label: 'Branch Orders',
    group: 'Operations',
    desc: 'Internal supply requisitions, branch orders, fulfillment and dispatch logs',
    route: '/orders',
    icon: <ChefHat size={18} style={{ color: 'var(--primary)' }} />
  },
  {
    key: 'client_orders',
    label: 'Client Orders',
    group: 'Operations',
    desc: 'B2B client orders, delivery scheduling, wholesale accounts, and sales reports',
    route: '/client-orders',
    icon: <Briefcase size={18} style={{ color: '#20c997' }} />
  },
  {
    key: 'reservations',
    label: 'Table Reservations',
    group: 'Operations',
    desc: 'Customer table bookings, guest counts, reservation timeline, and seating logs',
    route: '/reservations',
    icon: <Calendar size={18} style={{ color: '#6610f2' }} />
  },
  {
    key: 'checklists',
    label: 'Daily Checklists',
    group: 'Operations',
    desc: 'Opening, shift handover, cleaning, closing forms and compliance history',
    route: '/checklists',
    icon: <ClipboardList size={18} style={{ color: '#28a745' }} />
  },
  {
    key: 'tasks',
    label: 'Task Manager',
    group: 'Operations',
    desc: 'Operational task assignments, staff deadlines, and completion tracking',
    route: '/tasks',
    icon: <CheckSquare size={18} style={{ color: '#0dcaf0' }} />
  },

  // Inventory & Purchasing
  {
    key: 'catalog',
    label: 'Item Catalog',
    group: 'Inventory',
    desc: 'Master ingredient database, items catalog, and unit definitions',
    route: '/catalog',
    icon: <Package size={18} style={{ color: '#0d6efd' }} />
  },
  {
    key: 'purchasing',
    label: 'Purchasing & Procurement',
    group: 'Inventory',
    desc: 'Supplier order creation, invoice uploads, and delivery receiving',
    route: '/purchasing',
    icon: <ShoppingCart size={18} style={{ color: '#ffc107' }} />
  },
  {
    key: 'suppliers',
    label: 'Supplier Management',
    group: 'Inventory',
    desc: 'Supplier directory, representative contacts, and delivery schedules',
    route: '/suppliers',
    icon: <Store size={18} style={{ color: '#17a2b8' }} />
  },
  {
    key: 'price_intelligence',
    label: 'Supplier Price Intelligence',
    group: 'Inventory',
    desc: 'Comparative supplier pricing, trend graphs, quotes, and price intelligence',
    route: '/price-intelligence',
    icon: <TrendingUp size={18} style={{ color: '#6f42c1' }} />
  },
  {
    key: 'waste',
    label: 'Waste Management',
    group: 'Inventory',
    desc: 'Log ingredient spoilage, food waste, prep loss, and financial waste analysis',
    route: '/waste',
    icon: <Trash2 size={18} style={{ color: '#dc3545' }} />
  },
  {
    key: 'missing_items',
    label: '86 Missing Items',
    group: 'Inventory',
    desc: 'Live 86 menu items toggle, out-of-stock reporting, and kitchen alerts',
    route: '/86',
    icon: <AlertTriangle size={18} style={{ color: '#fd7e14' }} />
  },
  {
    key: 'inventory_reporting',
    label: 'Inventory Management',
    group: 'Inventory',
    desc: 'Physical stock counts, audits, stock adjustments, and storage locations',
    route: '/inventory-reporting',
    icon: <ClipboardList size={18} style={{ color: '#10b981' }} />
  },
  {
    key: 'voids',
    label: 'Void Receipts',
    group: 'Inventory',
    desc: 'Audit POS cashier voids, manager authorizations, reasons, and totals',
    route: '/voids',
    icon: <Receipt size={18} style={{ color: '#1e5c4f' }} />
  },

  // People & HR
  {
    key: 'employees',
    label: 'Employees Registry',
    group: 'People',
    desc: 'Staff directory, contracts, salaries, and branch assignments',
    route: '/employees',
    icon: <Users size={18} style={{ color: '#0d6efd' }} />
  },
  {
    key: 'departments_sections',
    label: 'Departments & Sections',
    group: 'People',
    desc: 'Staff organization structure, departments (Floor, Kitchen, Management) and sub-departments/sections',
    route: '/departments-sections',
    icon: <Layers size={18} style={{ color: '#6366f1' }} />
  },
  {
    key: 'salary_payments',
    label: 'Salary Payments & Payroll',
    group: 'People',
    desc: 'Employee salary slips, cashouts, advance loans deduction, and monthly payroll validation',
    route: '/salary-payments',
    icon: <DollarSign size={18} style={{ color: '#16a34a' }} />
  },
  {
    key: 'attendance',
    label: 'Attendance & Timesheets',
    group: 'People',
    desc: 'GPS clock-in/out, live attendance hub, shift planning, and payroll validation',
    route: '/attendance',
    icon: <Clock size={18} style={{ color: '#007bff' }} />
  },
  {
    key: 'assessments',
    label: 'Employee Assessments',
    group: 'People',
    desc: 'Performance review templates, scoring criteria, and team evaluations',
    route: '/assessments',
    icon: <Target size={18} style={{ color: '#e83e8c' }} />
  },
  {
    key: 'tips',
    label: 'Tips Config & Distribution',
    group: 'People',
    desc: 'Tips pool calculation, point-based distribution shares, and collection logs',
    route: '/tips',
    icon: <DollarSign size={18} style={{ color: '#20c997' }} />
  },
  {
    key: 'permissions',
    label: 'Security & Matrix',
    group: 'People',
    desc: 'Role permissions matrix, department access, and user overrides',
    route: '/permissions',
    icon: <Shield size={18} style={{ color: '#1e5c4f' }} />,
    isCore: true
  },
  {
    key: 'signin_logs',
    label: 'Sign-In Logs',
    group: 'People',
    desc: 'Audit employee login history, IP addresses, timestamps, and access locations',
    route: '/signin-logs',
    icon: <History size={18} style={{ color: '#6c757d' }} />
  },

  // Customers & Service
  {
    key: 'complaints',
    label: 'Client Complaints',
    group: 'Customers',
    desc: 'Customer complaint tickets, department routing, and resolution logs',
    route: '/complaints',
    icon: <AlertCircle size={18} style={{ color: '#dc3545' }} />
  },
  {
    key: 'specials',
    label: 'Specials & Upsell',
    group: 'Customers',
    desc: 'Chef daily specials, high-margin upsell recommendations, and staff tips',
    route: '/specials',
    icon: <Sparkles size={18} style={{ color: '#e83e8c' }} />
  },

  // Analytics & Finance
  {
    key: 'finance',
    label: 'Financial Analytics',
    group: 'Analytics',
    desc: 'Financial performance dashboard, daily revenue, payment summaries, and credit',
    route: '/finance',
    icon: <TrendingUp size={18} style={{ color: '#198754' }} />
  },
  {
    key: 'payment_details',
    label: 'Payment Details',
    group: 'Analytics',
    desc: 'POS cashier daily payment method settlements and transaction breakdown',
    route: '/finance/payments',
    icon: <Receipt size={18} style={{ color: '#0d6efd' }} />
  },
  {
    key: 'reel_credit',
    label: 'Reel Credit',
    group: 'Analytics',
    desc: 'B2B client credit accounts, payment terms, and outstanding balances',
    route: '/reel-credit',
    icon: <Briefcase size={18} style={{ color: '#6f42c1' }} />
  },

  // Administration
  {
    key: 'branch_management',
    label: 'Branch Management',
    group: 'Administration',
    desc: 'Restaurant physical branch settings and storage areas',
    route: '/branch-management',
    icon: <Building2 size={18} style={{ color: '#0d6efd' }} />
  },
  {
    key: 'wallets',
    label: 'Manage E-Wallets',
    group: 'Administration',
    desc: 'Branch manager digital cash wallets, cash floats, and balance replenishment',
    route: '/wallets',
    icon: <DollarSign size={18} style={{ color: '#fd7e14' }} />
  },
  {
    key: 'news',
    label: 'News Management',
    group: 'Administration',
    desc: 'Internal company bulletins, team news feeds, and push announcement banners',
    route: '/news',
    icon: <Newspaper size={18} style={{ color: '#3b82f6' }} />
  },
  {
    key: 'sops',
    label: 'SOPs & Training',
    group: 'Administration',
    desc: 'Kitchen SOPs, operational standard manuals, and staff onboarding materials',
    route: '/sops',
    icon: <BookOpen size={18} style={{ color: '#9333ea' }} />
  },
  {
    key: 'menu',
    label: 'Menu Manual',
    group: 'Administration',
    desc: 'Digital recipes, preparation methods, allergen labels, and dish plating photos',
    route: '/menu',
    icon: <ChefHat size={18} style={{ color: '#fd7e14' }} />
  }
];

interface UserProfile {
  id: string;
  name?: string;
  role?: string;
  restaurant_id?: string;
  admin_permissions?: Record<string, boolean>;
  restaurants?: {
    id: string;
    name: string;
    settings?: {
      enabled_sections?: string[];
      is_vat_subscribed?: boolean;
    };
  };
}

export interface AdminUser {
  id: string;
  name: string;
  role: string;
  email?: string;
  branch?: string;
  departments?: string;
  restaurant_id?: string;
  admin_permissions?: Record<string, boolean>;
}

export default function PermissionsScreen({ user, onUpdateUser }: { user?: UserProfile; onUpdateUser?: (u: UserProfile) => void }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [permissions, setPermissions] = useState<any[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [users, setUsers] = useState<string[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'admin_user' | 'department' | 'user' | 'modules_visibility' | 'global_alerts'>('admin_user');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [globalSettings, setGlobalSettings] = useState<Record<string, boolean> | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number>(90000);
  const [vatRate, setVatRate] = useState<number>(11);
  const [isVatSubscribed, setIsVatSubscribed] = useState<boolean>(true);
  const [enabledSections, setEnabledSections] = useState<string[]>(
    user?.restaurants?.settings?.enabled_sections || MODULE_DEFINITIONS.map(m => m.key)
  );
  const [moduleFilterGroup, setModuleFilterGroup] = useState<string>('all');
  const [permFilterQuery, setPermFilterQuery] = useState<string>('');

  // Password modal state for Admin Users
  const [passwordModalUser, setPasswordModalUser] = useState<AdminUser | null>(null);
  const [passwordModalEmail, setPasswordModalEmail] = useState('');
  const [passwordModalPass, setPasswordModalPass] = useState('');
  const [showPasswordText, setShowPasswordText] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [permRes, deptsRes, usersRes, globalRes, exRateRes, vatRateRes, adminUsersRes] = await Promise.all([
        api.getAllAppPermissions(),
        api.getDepartmentsList(),
        api.getAllUsers(),
        api.getGlobalNotificationSettings(),
        api.getExchangeRate(user?.restaurant_id),
        api.getVatRate(user?.restaurant_id),
        api.getAdminUsers()
      ]);
      
      if (permRes.success && permRes.data) {
        setPermissions(permRes.data);
      }
      
      if (adminUsersRes.success && adminUsersRes.data) {
        setAdminUsers(adminUsersRes.data);
      }
      
      if (deptsRes.success && deptsRes.data) {
        setDepartments(deptsRes.data.map((d: string | { name: string }) => typeof d === 'string' ? d : d.name));
      }
      
      if (usersRes.success && usersRes.data) {
        setUsers(usersRes.data.map((u: { name: string }) => u.name));
      }

      if (globalRes.success && globalRes.data) {
        try {
          const val = typeof globalRes.data.setting_value === 'string'
            ? JSON.parse(globalRes.data.setting_value)
            : globalRes.data.setting_value;
          setGlobalSettings(val);
        } catch (e) {
          console.error('Failed to parse notifications settings:', e);
        }
      }

      if (exRateRes.success && exRateRes.rate !== undefined) {
        setExchangeRate(exRateRes.rate);
      }

      if (vatRateRes.success && vatRateRes.rate !== undefined) {
        setVatRate(vatRateRes.rate);
      }

      const restId = user?.restaurant_id;
      if (restId) {
        const restRes = await api.getRestaurantById(restId);
        if (restRes.success && restRes.data) {
          const settings = restRes.data.settings || {};
          setIsVatSubscribed(settings.is_vat_subscribed !== false);
          if (Array.isArray(settings.enabled_sections) && settings.enabled_sections.length > 0) {
            setEnabledSections(settings.enabled_sections);
          } else {
            setEnabledSections(MODULE_DEFINITIONS.map(m => m.key));
          }
        }
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
  }, [fetchData]);

  const handleSaveSystemSettings = async () => {
    setSavingState('saving');
    try {
      const promises: Promise<{ success: boolean; error?: string; rate?: number; data?: unknown }>[] = [];

      const restId = user?.restaurant_id;
      if (restId) {
        const restRes = await api.getRestaurantById(restId);
        const currentSettings = (restRes.success && restRes.data) ? (restRes.data.settings || {}) : (user?.restaurants?.settings || {});
        const updatedSettings = {
          ...currentSettings,
          enabled_sections: enabledSections,
          is_vat_subscribed: isVatSubscribed,
          exchange_rate: exchangeRate,
          vat_rate: vatRate
        };
        promises.push(api.updateRestaurantSettings(restId, updatedSettings));
      } else {
        promises.push(
          api.updateExchangeRate(exchangeRate),
          api.updateVatRate(vatRate)
        );
      }

      const results = await Promise.all(promises);
      const allSuccess = results.every(res => res.success);
      if (allSuccess) {
        setSavingState('saved');
        if (onUpdateUser && user && restId) {
          const restRes = await api.getRestaurantById(restId);
          if (restRes.success && restRes.data) {
            onUpdateUser({
              ...user,
              restaurants: restRes.data
            });
          }
        }
        setTimeout(() => setSavingState('idle'), 2000);
      } else {
        setSavingState('error');
        alert('Failed to save settings');
      }
    } catch (e: unknown) {
      console.error(e);
      setSavingState('error');
      alert('Error saving settings: ' + (e instanceof Error ? e.message || 'Unknown error' : String(e)));
    }
  };

  const sidebarItems = useMemo(() => {
    if (activeTab === 'global_alerts') {
      return [
        {
          id: 'global_settings',
          name: 'Notification Toggles',
          hasConfig: true
        }
      ];
    }
    if (activeTab === 'admin_user') {
      const q = searchQuery.toLowerCase().trim();
      return adminUsers
        .filter(u => {
          if (!q) return true;
          return (u.name || '').toLowerCase().includes(q) ||
                 (u.email || '').toLowerCase().includes(q) ||
                 (u.role || '').toLowerCase().includes(q) ||
                 (u.branch || '').toLowerCase().includes(q);
        })
        .map(u => ({
          id: u.id,
          name: u.name || u.email || 'Unnamed Admin',
          role: u.role,
          email: u.email,
          branch: u.branch,
          hasConfig: !!(u.admin_permissions && Object.keys(u.admin_permissions).length > 0),
          badgeText: u.role === 'SuperAdmin' ? 'SuperAdmin' : u.role
        }));
    }
    if (activeTab === 'modules_visibility') {
      const groups = [
        { id: 'all', name: 'All Modules' },
        { id: 'Operations', name: 'Operations' },
        { id: 'Inventory', name: 'Inventory & Procurement' },
        { id: 'People', name: 'People & HR' },
        { id: 'Customers', name: 'Customers & Service' },
        { id: 'Analytics', name: 'Analytics & Finance' },
        { id: 'Administration', name: 'Administration' },
      ];
      return groups
        .filter(g => g.name.toLowerCase().includes(searchQuery.toLowerCase()))
        .map(g => {
          const total = g.id === 'all'
            ? MODULE_DEFINITIONS.length
            : MODULE_DEFINITIONS.filter(m => m.group === g.id).length;
          const activeCount = g.id === 'all'
            ? MODULE_DEFINITIONS.filter(m => enabledSections.includes(m.key)).length
            : MODULE_DEFINITIONS.filter(m => m.group === g.id && enabledSections.includes(m.key)).length;
          return {
            id: g.id,
            name: g.name,
            hasConfig: activeCount > 0,
            badgeText: `${activeCount}/${total}`
          };
        });
    }
    const list = activeTab === 'department' ? departments : users;
    return list
      .filter(item => item.toLowerCase().includes(searchQuery.toLowerCase()))
      .map(name => {
        const id = activeTab === 'department' ? `dept:${name}` : `user:${name}`;
        const hasConfig = permissions.some(p => p.id === id);
        return {
          id,
          name,
          hasConfig
        };
      });
  }, [activeTab, adminUsers, departments, users, permissions, searchQuery, enabledSections]);

  useEffect(() => {
    if (activeTab === 'modules_visibility') {
      setSelectedEntityId(moduleFilterGroup);
    } else if (activeTab === 'global_alerts') {
      setSelectedEntityId('global_settings');
    } else if (sidebarItems.length > 0 && (!selectedEntityId || !sidebarItems.some(item => item.id === selectedEntityId))) {
      setSelectedEntityId(sidebarItems[0].id);
    }
  }, [sidebarItems, selectedEntityId, activeTab, moduleFilterGroup]);

  const getSelectedPermission = () => {
    if (!selectedEntityId) return null;
    const found = permissions.find(p => p.id === selectedEntityId);
    if (found) return found;

    const [type, name] = selectedEntityId.split(':');
    const rid = user?.restaurant_id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return {
      ...DEFAULT_PERMISSIONS,
      id: selectedEntityId,
      type: type as 'department' | 'user',
      name: name,
      ...(rid && uuidRegex.test(rid) ? { restaurant_id: rid } : {})
    };
  };

  const handleToggle = async (field: string, value: boolean) => {
    if (!selectedEntityId) return;
    
    setSavingState('saving');
    const current = getSelectedPermission();
    if (!current) return;
    
    const updated = {
      ...current,
      [field]: value
    };
    
    // Optimistic state update
    setPermissions(prev => {
      const exists = prev.some(p => p.id === selectedEntityId);
      if (exists) {
        return prev.map(p => p.id === selectedEntityId ? updated : p);
      } else {
        return [...prev, updated];
      }
    });
    
    const res = await api.saveAppPermission(updated);
    if (res.success) {
      setSavingState('saved');
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData(); // Reset from DB
      alert('Failed to save permissions: ' + (res.error || 'Unknown error'));
    }
  };

  const handleGlobalToggle = async (key: string, enabled: boolean) => {
    if (!globalSettings) return;
    
    setSavingState('saving');
    const updatedSettings = {
      ...globalSettings,
      [key]: enabled
    };
    
    setGlobalSettings(updatedSettings);
    
    const res = await api.saveGlobalNotificationSettings(updatedSettings);
    if (res.success) {
      setSavingState('saved');
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      const fetchAgain = await api.getGlobalNotificationSettings();
      if (fetchAgain.success && fetchAgain.data) {
        try {
          const val = typeof fetchAgain.data.setting_value === 'string'
            ? JSON.parse(fetchAgain.data.setting_value)
            : fetchAgain.data.setting_value;
          setGlobalSettings(val);
        } catch {
          // Ignore parser issues
        }
      }
      alert('Failed to save global notification settings: ' + (res.error || 'Unknown error'));
    }
  };

  const handleToggleDept = async (deptName: string) => {
    if (!selectedEntityId) return;
    
    setSavingState('saving');
    const current = getSelectedPermission();
    if (!current) return;
    
    const arr = (current.allowed_departments || '')
      .split(',')
      .map((d: string) => d.trim())
      .filter(Boolean);
      
    let newArr;
    if (arr.includes(deptName)) {
      newArr = arr.filter((d: string) => d !== deptName);
    } else {
      newArr = [...arr, deptName];
    }
    const newValue = newArr.join(', ');
    
    const updated = {
      ...current,
      allowed_departments: newValue
    };
    
    // Optimistic state update
    setPermissions(prev => {
      const exists = prev.some(p => p.id === selectedEntityId);
      if (exists) {
        return prev.map(p => p.id === selectedEntityId ? updated : p);
      } else {
        return [...prev, updated];
      }
    });
    
    const res = await api.saveAppPermission(updated);
    if (res.success) {
      setSavingState('saved');
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData(); // Reset from DB
      alert('Failed to save allowed departments: ' + (res.error || 'Unknown error'));
    }
  };

  const handleToggleCategory = async (categoryId: string, enableAll: boolean) => {
    if (!selectedEntityId) return;
    const current = getSelectedPermission();
    if (!current) return;
    const cat = CATEGORIES.find(c => c.id === categoryId);
    if (!cat) return;

    setSavingState('saving');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated: any = { ...current };
    cat.permissions.forEach(p => {
      updated[p.key] = enableAll;
    });

    // Optimistic state update
    setPermissions(prev => {
      const exists = prev.some(p => p.id === selectedEntityId);
      if (exists) {
        return prev.map(p => p.id === selectedEntityId ? updated : p);
      } else {
        return [...prev, updated];
      }
    });

    const res = await api.saveAppPermission(updated);
    if (res.success) {
      setSavingState('saved');
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData();
      alert('Failed to save category permissions: ' + (res.error || 'Unknown error'));
    }
  };

  const handleToggleAllPermissions = async (enableAll: boolean) => {
    if (!selectedEntityId) return;
    const current = getSelectedPermission();
    if (!current) return;

    setSavingState('saving');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated: any = { ...current };
    CATEGORIES.forEach(cat => {
      cat.permissions.forEach(p => {
        updated[p.key] = enableAll;
      });
    });

    // Optimistic state update
    setPermissions(prev => {
      const exists = prev.some(p => p.id === selectedEntityId);
      if (exists) {
        return prev.map(p => p.id === selectedEntityId ? updated : p);
      } else {
        return [...prev, updated];
      }
    });

    const res = await api.saveAppPermission(updated);
    if (res.success) {
      setSavingState('saved');
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData();
      alert('Failed to save permissions: ' + (res.error || 'Unknown error'));
    }
  };

  const handleToggleModuleVisibility = async (moduleKey: string, enable: boolean) => {
    if (moduleKey === 'permissions' && !enable) {
      alert('Security Matrix cannot be hidden as it is required to manage app permissions.');
      return;
    }

    setSavingState('saving');
    let nextSections: string[];
    if (enable) {
      nextSections = Array.from(new Set([...enabledSections, moduleKey]));
    } else {
      nextSections = enabledSections.filter(k => k !== moduleKey);
    }

    setEnabledSections(nextSections);

    const restId = user?.restaurant_id;
    if (!restId) {
      setSavingState('error');
      alert('No restaurant ID found for user.');
      return;
    }

    try {
      const restRes = await api.getRestaurantById(restId);
      const currentSettings = (restRes.success && restRes.data) ? (restRes.data.settings || {}) : (user?.restaurants?.settings || {});
      const updatedSettings = {
        ...currentSettings,
        enabled_sections: nextSections
      };

      const res = await api.updateRestaurantSettings(restId, updatedSettings);
      if (res.success) {
        setSavingState('saved');
        if (onUpdateUser && user) {
          onUpdateUser({
            ...user,
            restaurants: {
              ...(user.restaurants || { id: restId, name: 'Neo Beirut' }),
              settings: updatedSettings
            }
          });
        }
        setTimeout(() => setSavingState('idle'), 2000);
      } else {
        setSavingState('error');
        alert('Failed to update module visibility: ' + (res.error || 'Unknown error'));
        fetchData();
      }
    } catch (err) {
      setSavingState('error');
      console.error('Error saving module visibility:', err);
      alert('Error saving module visibility');
    }
  };

  const handleSetAllModules = async (enableAll: boolean) => {
    setSavingState('saving');
    const allKeys = MODULE_DEFINITIONS.map(m => m.key);
    const nextSections = enableAll ? allKeys : ['permissions'];
    setEnabledSections(nextSections);

    const restId = user?.restaurant_id;
    if (!restId) return;

    try {
      const restRes = await api.getRestaurantById(restId);
      const currentSettings = (restRes.success && restRes.data) ? (restRes.data.settings || {}) : (user?.restaurants?.settings || {});
      const updatedSettings = {
        ...currentSettings,
        enabled_sections: nextSections
      };

      const res = await api.updateRestaurantSettings(restId, updatedSettings);
      if (res.success) {
        setSavingState('saved');
        if (onUpdateUser && user) {
          onUpdateUser({
            ...user,
            restaurants: {
              ...(user.restaurants || { id: restId, name: 'Neo Beirut' }),
              settings: updatedSettings
            }
          });
        }
        setTimeout(() => setSavingState('idle'), 2000);
      } else {
        setSavingState('error');
        alert('Failed to update modules: ' + (res.error || 'Unknown error'));
        fetchData();
      }
    } catch (err) {
      setSavingState('error');
      console.error(err);
    }
  };

  const selectedAdminUser = useMemo(() => {
    if (activeTab !== 'admin_user') return null;
    return adminUsers.find(u => u.id === selectedEntityId) || adminUsers[0] || null;
  }, [activeTab, adminUsers, selectedEntityId]);

  const handleAdminPermToggle = async (userId: string, moduleOrActionKey: string, value: boolean) => {
    const targetUser = adminUsers.find(u => u.id === userId);
    if (!targetUser) return;
    if (targetUser.role?.toLowerCase() === 'superadmin') {
      alert('SuperAdmin accounts have root system access and cannot be restricted.');
      return;
    }

    setSavingState('saving');
    const roleLower = (targetUser.role || '').toLowerCase();
    const defaults = roleLower === 'admin'
      ? { ...DEFAULT_ADMIN_MODULE_PERMISSIONS }
      : { ...DEFAULT_MANAGER_ADMIN_PERMISSIONS };

    const current = (targetUser.admin_permissions && Object.keys(targetUser.admin_permissions).length > 0)
      ? { ...targetUser.admin_permissions }
      : { ...defaults };

    const updated = {
      ...current,
      [moduleOrActionKey]: value
    };

    setAdminUsers(prev => prev.map(u => u.id === userId ? { ...u, admin_permissions: updated } : u));

    const res = await api.saveAdminUserPermissions(
      userId,
      updated,
      targetUser.name,
      targetUser.role
    );

    if (res.success) {
      setSavingState('saved');
      if (user && (user.id === userId || user.name === targetUser.name) && onUpdateUser) {
        onUpdateUser({
          ...user,
          admin_permissions: updated
        });
      }
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData();
      alert('Failed to save admin user permissions: ' + (res.error || 'Unknown error'));
    }
  };

  const handleApplyAdminPreset = async (userId: string, preset: 'all_on' | 'all_off' | 'operations' | 'hr' | 'inventory' | 'finance') => {
    const targetUser = adminUsers.find(u => u.id === userId);
    if (!targetUser) return;
    if (targetUser.role?.toLowerCase() === 'superadmin') {
      alert('SuperAdmin permissions cannot be modified.');
      return;
    }

    setSavingState('saving');
    let newPerms: Record<string, boolean> = {};

    if (preset === 'all_on') {
      MODULE_DEFINITIONS.forEach(m => { newPerms[m.key] = true; });
    } else if (preset === 'all_off') {
      MODULE_DEFINITIONS.forEach(m => { newPerms[m.key] = false; });
    } else if (preset === 'operations') {
      newPerms = { ...DEFAULT_MANAGER_ADMIN_PERMISSIONS };
      ['orders', 'client_orders', 'reservations', 'checklists', 'tasks', 'voids', 'missing_items', 'sops'].forEach(k => {
        newPerms[k] = true;
      });
      ['salary_payments', 'finance', 'payment_details', 'reel_credit', 'permissions', 'employees'].forEach(k => {
        newPerms[k] = false;
      });
    } else if (preset === 'hr') {
      MODULE_DEFINITIONS.forEach(m => { newPerms[m.key] = false; });
      ['employees', 'departments_sections', 'salary_payments', 'assessments', 'attendance', 'tips', 'signin_logs'].forEach(k => {
        newPerms[k] = true;
      });
    } else if (preset === 'inventory') {
      MODULE_DEFINITIONS.forEach(m => { newPerms[m.key] = false; });
      ['catalog', 'purchasing', 'suppliers', 'price_intelligence', 'waste', 'missing_items', 'inventory_reporting'].forEach(k => {
        newPerms[k] = true;
      });
    } else if (preset === 'finance') {
      MODULE_DEFINITIONS.forEach(m => { newPerms[m.key] = false; });
      ['finance', 'payment_details', 'reel_credit'].forEach(k => {
        newPerms[k] = true;
      });
    }

    setAdminUsers(prev => prev.map(u => u.id === userId ? { ...u, admin_permissions: newPerms } : u));

    const res = await api.saveAdminUserPermissions(
      userId,
      newPerms,
      targetUser.name,
      targetUser.role
    );

    if (res.success) {
      setSavingState('saved');
      if (user && (user.id === userId || user.name === targetUser.name) && onUpdateUser) {
        onUpdateUser({ ...user, admin_permissions: newPerms });
      }
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData();
      alert('Failed to save preset: ' + (res.error || 'Unknown error'));
    }
  };

  const handleToggleAdminCategory = async (userId: string, categoryGroup: string, enableAll: boolean) => {
    const targetUser = adminUsers.find(u => u.id === userId);
    if (!targetUser) return;
    if (targetUser.role?.toLowerCase() === 'superadmin') {
      alert('SuperAdmin permissions cannot be modified.');
      return;
    }

    setSavingState('saving');
    const roleLower = (targetUser.role || '').toLowerCase();
    const defaults = roleLower === 'admin'
      ? { ...DEFAULT_ADMIN_MODULE_PERMISSIONS }
      : { ...DEFAULT_MANAGER_ADMIN_PERMISSIONS };

    const current = (targetUser.admin_permissions && Object.keys(targetUser.admin_permissions).length > 0)
      ? { ...targetUser.admin_permissions }
      : { ...defaults };

    const updated = { ...current };
    MODULE_DEFINITIONS.filter(m => m.group === categoryGroup).forEach(m => {
      updated[m.key] = enableAll;
    });

    setAdminUsers(prev => prev.map(u => u.id === userId ? { ...u, admin_permissions: updated } : u));

    const res = await api.saveAdminUserPermissions(
      userId,
      updated,
      targetUser.name,
      targetUser.role
    );

    if (res.success) {
      setSavingState('saved');
      if (user && (user.id === userId || user.name === targetUser.name) && onUpdateUser) {
        onUpdateUser({ ...user, admin_permissions: updated });
      }
      setTimeout(() => setSavingState('idle'), 2000);
    } else {
      setSavingState('error');
      fetchData();
      alert('Failed to update category: ' + (res.error || 'Unknown error'));
    }
  };

  const handleOpenPasswordModal = (target: AdminUser) => {
    setPasswordModalUser(target);
    setPasswordModalEmail(target.email || '');
    setPasswordModalPass('');
    setShowPasswordText(false);
    setPasswordMsg(null);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    if (!passwordModalEmail.trim()) {
      setPasswordMsg({ type: 'error', text: 'Email is required for Web Portal login.' });
      return;
    }
    if (passwordModalPass.length < 6) {
      setPasswordMsg({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    setPasswordSaving(true);
    setPasswordMsg(null);
    const res = await api.setUserPortalCredentials(
      passwordModalUser.id,
      passwordModalEmail.trim().toLowerCase(),
      passwordModalPass
    );
    setPasswordSaving(false);

    if (res.success) {
      setPasswordMsg({ type: 'success', text: 'Web Portal login credentials updated successfully!' });
      setAdminUsers(prev => prev.map(u => u.id === passwordModalUser.id ? { ...u, email: passwordModalEmail.trim().toLowerCase() } : u));
      setTimeout(() => {
        setPasswordModalUser(null);
      }, 1400);
    } else {
      setPasswordMsg({ type: 'error', text: res.error || 'Failed to update credentials' });
    }
  };

  const selectedPermission = getSelectedPermission();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <style>{`
        .permissions-container {
          display: flex;
          gap: 24px;
          height: calc(100vh - 150px);
          min-height: 500px;
          margin-top: 16px;
        }
        
        .entity-sidebar {
          width: 300px;
          display: flex;
          flex-direction: column;
          background-color: var(--surface);
          border-radius: var(--radius);
          border: 1px solid var(--border);
          overflow: hidden;
        }
        
        .tabs-header {
          display: grid;
          grid-template-columns: 1fr 1fr;
          border-bottom: 1px solid var(--border);
          background-color: #f8f9fa;
        }
        
        .tab-btn {
          padding: 10px 6px;
          border: none;
          background: none;
          font-weight: 600;
          font-size: 12px;
          cursor: pointer;
          color: var(--text-muted);
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          border-bottom: 2px solid transparent;
          border-right: 1px solid var(--border);
          transition: all 0.2s;
          white-space: nowrap;
        }

        .tab-btn:nth-child(2n) {
          border-right: none;
        }
        
        .tab-btn.active {
          color: var(--primary);
          border-bottom-color: var(--primary);
          background-color: #ffffff;
        }

        .quick-action-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          padding: 6px 12px;
          border-radius: 6px;
          border: 1px solid var(--border);
          background-color: #ffffff;
          cursor: pointer;
          transition: all 0.15s;
        }

        .quick-action-btn:hover {
          background-color: #f8f9fa;
          border-color: #adb5bd;
        }

        .quick-action-btn.grant {
          color: #15803d;
          border-color: #bbf7d0;
          background-color: #f0fdf4;
        }

        .quick-action-btn.grant:hover {
          background-color: #dcfce7;
        }

        .quick-action-btn.revoke {
          color: #b91c1c;
          border-color: #fecaca;
          background-color: #fef2f2;
        }

        .quick-action-btn.revoke:hover {
          background-color: #fee2e2;
        }
        
        .search-box {
          padding: 10px;
          border-bottom: 1px solid var(--border);
          display: flex;
          align-items: center;
          background-color: #ffffff;
          position: relative;
        }
        
        .search-input {
          width: 100%;
          padding: 8px 12px 8px 32px;
          border: 1px solid var(--border);
          border-radius: var(--radius);
          font-size: 13px;
          outline: none;
          transition: border-color 0.2s;
        }
        
        .search-input:focus {
          border-color: var(--primary);
        }
        
        .search-icon {
          position: absolute;
          left: 20px;
          color: var(--text-muted);
        }
        
        .entity-list {
          flex: 1;
          overflow-y: auto;
          padding: 6px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        
        .entity-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 12px;
          border-radius: var(--radius);
          cursor: pointer;
          transition: all 0.15s;
          border: 1px solid transparent;
        }
        
        .entity-item:hover {
          background-color: #f1f3f5;
        }
        
        .entity-item.active {
          background-color: #e8f2f0;
          border-color: rgba(30, 92, 79, 0.2);
        }
        
        .entity-name {
          font-weight: 600;
          font-size: 13px;
          color: var(--text-main);
        }
        
        .entity-badge {
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 10px;
          font-weight: 500;
        }
        
        .entity-badge.configured {
          background-color: #d4edda;
          color: #155724;
        }
        
        .entity-badge.default {
          background-color: #e2e3e5;
          color: #383d41;
        }
        
        .details-panel {
          flex: 1;
          display: flex;
          flex-direction: column;
          background-color: var(--surface);
          border-radius: var(--radius);
          border: 1px solid var(--border);
          overflow: hidden;
        }
        
        .details-header {
          padding: 16px 20px;
          border-bottom: 1px solid var(--border);
          background-color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        
        .details-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        
        .details-title {
          font-size: 18px;
          font-weight: 700;
          color: #1a1a1a;
        }
        
        .saving-badge {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 500;
          padding: 3px 8px;
          border-radius: 12px;
          transition: all 0.3s;
        }
        
        .saving-badge.idle {
          color: var(--text-muted);
          background-color: #f8f9fa;
        }
        
        .saving-badge.saving {
          color: #0c5460;
          background-color: #d1ecf1;
        }
        
        .saving-badge.saved {
          color: #155724;
          background-color: #d4edda;
        }
        
        .saving-badge.error {
          color: #721c24;
          background-color: #f8d7da;
        }
        
        .details-body {
          flex: 1;
          overflow-y: auto;
          background-color: #f8f9fa;
        }
        
        .cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 16px;
          padding: 20px;
        }
        
        .category-card {
          background-color: #ffffff;
          border-radius: var(--radius);
          border: 1px solid var(--border);
          padding: 16px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.02);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        
        .card-header {
          display: flex;
          align-items: center;
          gap: 8px;
          border-bottom: 1px solid #f1f3f5;
          padding-bottom: 8px;
        }
        
        .card-title {
          font-weight: 700;
          font-size: 14px;
          color: #333333;
        }
        
        .permission-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        
        .permission-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        
        .permission-label {
          font-size: 13px;
          color: #495057;
          font-weight: 500;
        }
        
        .custom-switch {
          position: relative;
          display: inline-block;
          width: 40px;
          height: 20px;
          flex-shrink: 0;
        }
        
        .custom-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        
        .switch-slider {
          position: absolute;
          cursor: pointer;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: #ced4da;
          transition: .2s;
          border-radius: 20px;
        }
        
        .switch-slider:before {
          position: absolute;
          content: "";
          height: 14px;
          width: 14px;
          left: 3px;
          bottom: 3px;
          background-color: white;
          transition: .2s;
          border-radius: 50%;
          box-shadow: 0 1px 2px rgba(0,0,0,0.15);
        }
        
        input:checked + .switch-slider {
          background-color: var(--primary);
        }
        
        input:checked + .switch-slider:before {
          transform: translateX(20px);
        }
        
        .allowed-depts-card {
          grid-column: 1 / -1;
          background-color: #ffffff;
          border-radius: var(--radius);
          border: 1px solid var(--border);
          padding: 16px;
        }
        
        .chips-container {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 10px;
        }
        
        .dept-chip {
          padding: 6px 12px;
          border-radius: 16px;
          font-size: 12px;
          font-weight: 600;
          border: 1px solid var(--border);
          background-color: #ffffff;
          color: var(--text-main);
          cursor: pointer;
          transition: all 0.15s;
          display: flex;
          align-items: center;
          gap: 4px;
        }
        
        .dept-chip:hover {
          background-color: #f8f9fa;
          border-color: #adb5bd;
        }
        
        .dept-chip.active {
          background-color: var(--primary);
          border-color: var(--primary);
          color: #ffffff;
        }
        
        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100%;
          padding: 40px;
          text-align: center;
          color: var(--text-muted);
        }
        
        .global-settings-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
          gap: 20px;
          padding: 20px;
        }
        
        .global-module-card {
          background-color: #ffffff;
          border-radius: var(--radius);
          border: 1px solid var(--border);
          padding: 20px;
          display: flex;
          align-items: flex-start;
          gap: 16px;
          transition: all 0.2s ease-in-out;
          position: relative;
        }
        
        .global-module-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(0,0,0,0.05);
          border-color: rgba(30, 92, 79, 0.3);
        }
        
        .global-icon-wrapper {
          padding: 10px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        
        .global-module-info {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        
        .global-module-title {
          font-weight: 700;
          font-size: 14px;
          color: #1f2937;
        }
        
        .global-module-desc {
          font-size: 12px;
          color: #6b7280;
          line-height: 1.4;
        }
        
        .global-header-card {
          background: linear-gradient(135deg, #1e5c4f 0%, #11362e 100%);
          border-radius: var(--radius);
          padding: 20px;
          margin: 20px 20px 0 20px;
          color: #ffffff;
          box-shadow: 0 4px 15px rgba(30, 92, 79, 0.15);
        }
        
        .global-header-card h3 {
          margin: 0 0 6px 0;
          font-size: 16px;
          font-weight: 800;
        }
        
        .global-header-card p {
          margin: 0;
          font-size: 13px;
          opacity: 0.9;
          line-height: 1.4;
        }
      `}</style>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#111827', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Shield size={28} style={{ color: 'var(--primary)' }} /> App Access Matrix
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: '4px 0 0 0', fontSize: '14px' }}>
            Manage which departments and users can access specific app modules.
          </p>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1 }}>
          <Loader2 size={32} className="spin" style={{ color: 'var(--primary)' }} />
        </div>
      ) : (
        <div className="permissions-container">
          {/* Sidebar */}
          <div className="entity-sidebar">
            <div className="tabs-header">
              <button 
                className={`tab-btn ${activeTab === 'admin_user' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('admin_user');
                  setSelectedEntityId(null);
                  setSearchQuery('');
                }}
              >
                <ShieldCheck size={14} />
                Admin Users
              </button>
              <button 
                className={`tab-btn ${activeTab === 'department' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('department');
                  setSelectedEntityId(null);
                  setSearchQuery('');
                }}
              >
                <Users size={14} />
                Departments
              </button>
              <button 
                className={`tab-btn ${activeTab === 'user' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('user');
                  setSelectedEntityId(null);
                  setSearchQuery('');
                }}
              >
                <User size={14} />
                Staff Users
              </button>
              <button 
                className={`tab-btn ${activeTab === 'modules_visibility' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('modules_visibility');
                  setSelectedEntityId(moduleFilterGroup);
                  setSearchQuery('');
                }}
              >
                <Eye size={14} />
                Visibility
              </button>
              <button 
                className={`tab-btn ${activeTab === 'global_alerts' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('global_alerts');
                  setSelectedEntityId('global_settings');
                  setSearchQuery('');
                }}
              >
                <Sliders size={14} />
                Settings
              </button>
            </div>

            {activeTab !== 'global_alerts' && (
              <div className="search-box">
                <Search size={16} className="search-icon" />
                <input 
                  type="text" 
                  className="search-input" 
                  placeholder={
                    activeTab === 'admin_user'
                      ? 'Search admin users...'
                      : activeTab === 'modules_visibility'
                        ? 'Filter module groups...'
                        : `Search ${activeTab}s...`
                  }
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            )}

            <div className="entity-list">
              {sidebarItems.map(item => {
                const isActive = activeTab === 'modules_visibility'
                  ? moduleFilterGroup === item.id
                  : selectedEntityId === item.id;

                return (
                  <div 
                    key={item.id}
                    className={`entity-item ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      if (activeTab === 'modules_visibility') {
                        setModuleFilterGroup(item.id);
                        setSelectedEntityId(item.id);
                      } else {
                        setSelectedEntityId(item.id);
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {activeTab === 'admin_user' ? (
                        <ShieldCheck size={14} color="var(--primary)" />
                      ) : activeTab === 'department' ? (
                        <Shield size={14} color="var(--primary)" />
                      ) : activeTab === 'user' ? (
                        <User size={14} color="var(--primary)" />
                      ) : activeTab === 'modules_visibility' ? (
                        <LayoutGrid size={14} color="var(--primary)" />
                      ) : (
                        <Sliders size={14} color="var(--primary)" />
                      )}
                      <span className="entity-name">{item.name}</span>
                    </div>
                    <span className={`entity-badge ${item.hasConfig ? 'configured' : 'default'}`}>
                      {activeTab === 'admin_user'
                        ? (item as any).badgeText
                        : activeTab === 'modules_visibility'
                          ? (item as any).badgeText
                          : activeTab === 'global_alerts'
                            ? 'Active'
                            : item.hasConfig
                              ? 'Configured'
                              : 'Default'}
                    </span>
                  </div>
                );
              })}
              {sidebarItems.length === 0 && (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  No items found.
                </div>
              )}
            </div>
          </div>

          {/* Details Form */}
          <div className="details-panel">
            {activeTab === 'global_alerts' ? (
              <>
                <div className="details-header">
                  <div className="details-title-row">
                    <Sliders size={20} color="var(--primary)" />
                    <span className="details-title">System Settings</span>
                    <span className="entity-badge configured">
                      Admin Settings
                    </span>
                  </div>

                  <div className={`saving-badge ${savingState}`}>
                    {savingState === 'saving' && (
                      <>
                        <Loader2 size={12} className="spin" />
                        <span>Saving Settings...</span>
                      </>
                    )}
                    {savingState === 'saved' && (
                      <>
                        <CheckCircle2 size={12} />
                        <span>Changes Saved</span>
                      </>
                    )}
                    {savingState === 'error' && (
                      <>
                        <AlertCircle size={12} />
                        <span>Error Saving</span>
                      </>
                    )}
                    {savingState === 'idle' && (
                      <>
                        <CheckCircle2 size={12} style={{ opacity: 0.5 }} />
                        <span>Settings Synced</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="details-body" style={{ display: 'flex', flexDirection: 'column' }}>
                  <div className="global-header-card" style={{ background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', marginTop: '0', marginBottom: '20px' }}>
                    <h3>System Parameter Settings</h3>
                    <p>
                      Configure restaurant-specific business constants like LBP exchange rate and Lebanese VAT percentage.
                    </p>
                    
                    <div style={{ display: 'flex', gap: '20px', marginTop: '15px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <label style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', opacity: 0.9, display: 'block', marginBottom: '4px' }}>USD to LBP Exchange Rate</label>
                        <input 
                          type="number" step="any" 
                          value={exchangeRate} 
                          onChange={(e) => setExchangeRate(Number(e.target.value) || 0)}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.3)', backgroundColor: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '14px', fontWeight: 'bold' }}
                        />
                      </div>
                      
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <label style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', opacity: 0.9, display: 'block', marginBottom: '4px' }}>VAT Percentage (%)</label>
                        <input 
                          type="number" step="any" 
                          value={vatRate} 
                          onChange={(e) => setVatRate(Number(e.target.value) || 0)}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.3)', backgroundColor: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '14px', fontWeight: 'bold' }}
                        />
                      </div>

                      <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <label style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', opacity: 0.9, display: 'block', marginBottom: '8px' }}>VAT Subscribed (Yes/No)</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 'bold', color: !isVatSubscribed ? '#fff' : 'rgba(255,255,255,0.6)' }}>NO</span>
                          <label className="custom-switch">
                            <input 
                              type="checkbox" 
                              checked={isVatSubscribed} 
                              onChange={(e) => setIsVatSubscribed(e.target.checked)}
                            />
                            <span className="switch-slider" style={{ border: '1px solid rgba(255,255,255,0.4)', backgroundColor: 'rgba(255,255,255,0.2)' }}></span>
                          </label>
                          <span style={{ fontSize: '12px', fontWeight: 'bold', color: isVatSubscribed ? '#fff' : 'rgba(255,255,255,0.6)' }}>YES</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex' }}>
                        <button 
                          onClick={handleSaveSystemSettings}
                          className="auth-btn"
                          style={{ backgroundColor: 'var(--primary)', color: '#ffffff', border: 'none', fontWeight: 'bold', padding: '10px 20px', height: '38px', lineHeight: '18px', width: 'auto', cursor: 'pointer' }}
                        >
                          Save Settings
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="global-header-card">
                    <h3>Global Alerts Settings</h3>
                    <p>
                      Enable or disable automated push notifications system-wide. When a toggle is turned OFF,
                      no push notifications will be sent globally for that module, overriding any specific user
                      roles or individual permissions. Concerned staff roles and branches are dynamically calculated.
                    </p>
                  </div>
                  
                  <div className="global-settings-grid">
                    {GLOBAL_MODULES.map(module => {
                      const isEnabled = globalSettings ? !!globalSettings[module.key] : true;
                      return (
                        <div key={module.key} className="global-module-card">
                          <div className="global-icon-wrapper" style={{ backgroundColor: module.bg }}>
                            {module.icon}
                          </div>
                          <div className="global-module-info">
                            <span className="global-module-title">{module.title}</span>
                            <span className="global-module-desc">{module.desc}</span>
                          </div>
                          <label className="custom-switch" style={{ marginTop: '4px' }}>
                            <input 
                              type="checkbox" 
                              checked={isEnabled} 
                              onChange={(e) => handleGlobalToggle(module.key, e.target.checked)}
                            />
                            <span className="switch-slider"></span>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : activeTab === 'modules_visibility' ? (
              <>
                <div className="details-header">
                  <div className="details-title-row">
                    <Eye size={20} color="var(--primary)" />
                    <span className="details-title">Modules Visibility</span>
                    <span className="entity-badge configured">
                      {MODULE_DEFINITIONS.filter(m => enabledSections.includes(m.key)).length} of {MODULE_DEFINITIONS.length} Active
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div className={`saving-badge ${savingState}`}>
                      {savingState === 'saving' && (
                        <>
                          <Loader2 size={12} className="spin" />
                          <span>Saving Changes...</span>
                        </>
                      )}
                      {savingState === 'saved' && (
                        <>
                          <CheckCircle2 size={12} />
                          <span>Visibility Synced</span>
                        </>
                      )}
                      {savingState === 'error' && (
                        <>
                          <AlertCircle size={12} />
                          <span>Error Saving</span>
                        </>
                      )}
                      {savingState === 'idle' && (
                        <>
                          <CheckCircle2 size={12} style={{ opacity: 0.5 }} />
                          <span>Navigation Synced</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="details-body" style={{ display: 'flex', flexDirection: 'column' }}>
                  <div className="global-header-card" style={{ background: 'linear-gradient(135deg, #1e5c4f 0%, #11362e 100%)', marginTop: 0, marginBottom: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                      <div style={{ flex: 1, minWidth: '280px' }}>
                        <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <LayoutGrid size={18} /> Restaurant Modules & Navigation Control
                        </h3>
                        <p>
                          Configure which modules are visible across the restaurant. Toggling a module OFF will immediately 
                          hide it from the sidebar navigation and disable its routes for all restaurant staff members.
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button 
                          onClick={() => handleSetAllModules(true)}
                          className="quick-action-btn grant"
                          style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff', borderColor: 'rgba(255,255,255,0.4)', padding: '7px 14px', fontSize: '12px' }}
                        >
                          <CheckCircle2 size={14} /> Enable All
                        </button>
                        <button 
                          onClick={() => handleSetAllModules(false)}
                          className="quick-action-btn revoke"
                          style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)', padding: '7px 14px', fontSize: '12px' }}
                        >
                          <EyeOff size={14} /> Hide All (Except Core)
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', marginTop: '16px', flexWrap: 'wrap' }}>
                      {[
                        { id: 'all', label: 'All Modules' },
                        { id: 'Operations', label: 'Operations' },
                        { id: 'Inventory', label: 'Inventory' },
                        { id: 'People', label: 'People & HR' },
                        { id: 'Customers', label: 'Customers' },
                        { id: 'Analytics', label: 'Analytics' },
                        { id: 'Administration', label: 'Administration' },
                      ].map(g => {
                        const isActive = moduleFilterGroup === g.id;
                        return (
                          <button
                            key={g.id}
                            onClick={() => setModuleFilterGroup(g.id)}
                            style={{
                              padding: '5px 12px',
                              borderRadius: '20px',
                              border: isActive ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.25)',
                              backgroundColor: isActive ? '#ffffff' : 'rgba(255,255,255,0.1)',
                              color: isActive ? '#1e5c4f' : '#ffffff',
                              fontWeight: 600,
                              fontSize: '12px',
                              cursor: 'pointer',
                              transition: 'all 0.15s'
                            }}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="cards-grid" style={{ paddingTop: '4px' }}>
                    {MODULE_DEFINITIONS
                      .filter(m => {
                        if (moduleFilterGroup !== 'all' && m.group !== moduleFilterGroup) return false;
                        if (searchQuery.trim() !== '') {
                          const q = searchQuery.toLowerCase();
                          return m.label.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q) || m.key.toLowerCase().includes(q);
                        }
                        return true;
                      })
                      .map(mod => {
                        const isVisible = enabledSections.includes(mod.key);
                        const isCore = mod.isCore;

                        return (
                          <div 
                            key={mod.key} 
                            className="category-card"
                            style={{
                              border: isVisible ? '1px solid var(--border)' : '1px dashed #ced4da',
                              backgroundColor: isVisible ? '#ffffff' : '#fdfdfd',
                              opacity: isVisible ? 1 : 0.8,
                              transition: 'all 0.2s ease-in-out'
                            }}
                          >
                            <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{
                                  width: '36px',
                                  height: '36px',
                                  borderRadius: '8px',
                                  backgroundColor: isVisible ? '#e8f2f0' : '#f1f3f5',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}>
                                  {mod.icon}
                                </div>
                                <div>
                                  <div className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>
                                    {mod.label}
                                  </div>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                    Route: <code style={{ backgroundColor: '#f1f3f5', padding: '1px 4px', borderRadius: '4px' }}>{mod.route}</code>
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                                <label className="custom-switch" title={isCore ? "Core security module cannot be hidden" : `Toggle ${mod.label} visibility`}>
                                  <input 
                                    type="checkbox" 
                                    checked={isVisible}
                                    disabled={isCore}
                                    onChange={(e) => handleToggleModuleVisibility(mod.key, e.target.checked)}
                                  />
                                  <span className="switch-slider" style={isCore ? { cursor: 'not-allowed', opacity: 0.7 } : {}}></span>
                                </label>
                              </div>
                            </div>

                            <p style={{ fontSize: '12px', color: '#495057', lineHeight: 1.4, margin: '6px 0 10px 0', minHeight: '34px' }}>
                              {mod.desc}
                            </p>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #f1f3f5', paddingTop: '10px', marginTop: 'auto' }}>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                Category: {mod.group}
                              </span>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span 
                                  style={{ 
                                    fontSize: '11px', 
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '10px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    backgroundColor: isVisible ? '#dcfce7' : '#fee2e2',
                                    color: isVisible ? '#15803d' : '#b91c1c'
                                  }}
                                >
                                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isVisible ? '#22c55e' : '#ef4444' }} />
                                  {isVisible ? 'VISIBLE' : 'HIDDEN'}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </>
            ) : activeTab === 'admin_user' ? (
              selectedAdminUser ? (
                (() => {
                  const isSuperAdmin = selectedAdminUser.role?.toLowerCase() === 'superadmin';
                  const roleLower = (selectedAdminUser.role || '').toLowerCase();
                  const defaults = roleLower === 'admin'
                    ? DEFAULT_ADMIN_MODULE_PERMISSIONS
                    : DEFAULT_MANAGER_ADMIN_PERMISSIONS;
                  const currentAdminPerms: Record<string, boolean> = isSuperAdmin
                    ? DEFAULT_ADMIN_MODULE_PERMISSIONS
                    : ((selectedAdminUser.admin_permissions && Object.keys(selectedAdminUser.admin_permissions).length > 0)
                      ? selectedAdminUser.admin_permissions
                      : defaults);

                  const ADMIN_GROUPS = ['Operations', 'Inventory', 'People', 'Customers', 'Analytics', 'Administration'] as const;

                  return (
                    <>
                      <div className="details-header">
                        <div className="details-title-row">
                          <ShieldCheck size={24} color="var(--primary)" />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span className="details-title">{selectedAdminUser.name}</span>
                              <span 
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '12px',
                                  backgroundColor: isSuperAdmin ? '#fef3c7' : '#e0e7ff',
                                  color: isSuperAdmin ? '#b45309' : '#3730a3'
                                }}
                              >
                                {selectedAdminUser.role}
                              </span>
                              {selectedAdminUser.branch && (
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', background: '#f1f3f5', padding: '2px 8px', borderRadius: '12px' }}>
                                  Branch: {selectedAdminUser.branch}
                                </span>
                              )}
                            </div>
                            {selectedAdminUser.email && (
                              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {selectedAdminUser.email}
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => handleOpenPasswordModal(selectedAdminUser)}
                            className="quick-action-btn"
                            style={{
                              backgroundColor: '#eff6ff',
                              borderColor: '#bfdbfe',
                              color: '#1d4ed8',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                            title="Set or reset Web Portal login password"
                          >
                            <Key size={13} />
                            Set / Change Password
                          </button>
                          {!isSuperAdmin && (
                            <>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'all_on')}
                                className="quick-action-btn grant"
                                title="Enable all admin modules"
                              >
                                <CheckSquare size={13} />
                                Grant All
                              </button>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'all_off')}
                                className="quick-action-btn revoke"
                                title="Disable all non-dashboard admin modules"
                              >
                                <Square size={13} />
                                Revoke All
                              </button>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'operations')}
                                className="quick-action-btn"
                                title="Apply operations manager access"
                              >
                                Ops Preset
                              </button>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'hr')}
                                className="quick-action-btn"
                                title="Apply HR & Payroll access"
                              >
                                HR Preset
                              </button>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'inventory')}
                                className="quick-action-btn"
                                title="Apply inventory & purchasing access"
                              >
                                Inventory
                              </button>
                              <button
                                onClick={() => handleApplyAdminPreset(selectedAdminUser.id, 'finance')}
                                className="quick-action-btn"
                                title="Apply financial analytics access"
                              >
                                Finance
                              </button>
                            </>
                          )}

                          <div className={`saving-badge ${savingState}`}>
                            {savingState === 'saving' && (
                              <>
                                <Loader2 size={12} className="spin" />
                                <span>Saving Permissions...</span>
                              </>
                            )}
                            {savingState === 'saved' && (
                              <>
                                <CheckCircle2 size={12} />
                                <span>Changes Saved</span>
                              </>
                            )}
                            {savingState === 'error' && (
                              <>
                                <AlertCircle size={12} />
                                <span>Error Saving</span>
                              </>
                            )}
                            {savingState === 'idle' && (
                              <>
                                <CheckCircle2 size={12} style={{ opacity: 0.5 }} />
                                <span>Access Synced</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="details-body">
                        {isSuperAdmin ? (
                          <div className="global-header-card" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', margin: '20px 20px 0 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              <Shield size={28} style={{ color: '#38bdf8' }} />
                              <div>
                                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#ffffff' }}>Root SuperAdmin Account</h3>
                                <p style={{ margin: '4px 0 0 0', fontSize: '13px', opacity: 0.9 }}>
                                  SuperAdmin accounts have permanent root authorization across the entire platform. Every web admin section, employee record, payroll, and configuration is unconditionally accessible.
                                </p>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="global-header-card" style={{ background: 'linear-gradient(135deg, #1e5c4f 0%, #11362e 100%)', margin: '20px 20px 0 20px' }}>
                            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <ShieldCheck size={18} /> Web Admin User Permissions Matrix
                            </h3>
                            <p>
                              Select which administrative modules and screens this user can view and manage in the web admin portal. 
                              Any module toggled OFF will be immediately hidden from their sidebar navigation and blocked from direct URL navigation.
                            </p>
                          </div>
                        )}

                        <div style={{ padding: '16px 20px 0 20px', display: 'flex', gap: '12px', alignItems: 'center' }}>
                          <div style={{ position: 'relative', flex: 1 }}>
                            <Search size={14} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                            <input 
                              type="text"
                              placeholder="Search admin modules or permissions (e.g. salary, orders, catalog, attendance, finance)..."
                              value={permFilterQuery}
                              onChange={(e) => setPermFilterQuery(e.target.value)}
                              style={{
                                width: '100%',
                                padding: '8px 12px 8px 34px',
                                borderRadius: '8px',
                                border: '1px solid var(--border)',
                                fontSize: '13px',
                                backgroundColor: '#ffffff',
                                outline: 'none'
                              }}
                            />
                          </div>
                          {permFilterQuery && (
                            <button 
                              onClick={() => setPermFilterQuery('')}
                              style={{
                                padding: '8px 12px',
                                fontSize: '12px',
                                background: '#e9ecef',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>

                        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                          {ADMIN_GROUPS.map(group => {
                            const q = permFilterQuery.toLowerCase().trim();
                            const groupModules = MODULE_DEFINITIONS.filter(m => m.group === group).filter(m => {
                              if (!q) return true;
                              return m.label.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q) || m.key.toLowerCase().includes(q);
                            });

                            if (groupModules.length === 0) return null;

                            const activeCount = groupModules.filter(m => isSuperAdmin || currentAdminPerms[m.key] !== false).length;
                            const allGroupActive = activeCount === groupModules.length;

                            return (
                              <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid var(--border)', paddingBottom: '8px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <span style={{ fontSize: '16px', fontWeight: 800, color: '#111827' }}>{group}</span>
                                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', backgroundColor: '#e5e7eb', color: '#374151' }}>
                                      {activeCount} of {groupModules.length} Active
                                    </span>
                                  </div>
                                  {!isSuperAdmin && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Group Access:</span>
                                      <label className="custom-switch" title={`Toggle all ${group} modules`}>
                                        <input 
                                          type="checkbox" 
                                          checked={allGroupActive}
                                          onChange={(e) => handleToggleAdminCategory(selectedAdminUser.id, group, e.target.checked)}
                                        />
                                        <span className="switch-slider"></span>
                                      </label>
                                    </div>
                                  )}
                                </div>

                                <div className="cards-grid" style={{ padding: 0 }}>
                                  {groupModules.map(mod => {
                                    const isPermitted = isSuperAdmin || currentAdminPerms[mod.key] !== false;

                                    return (
                                      <div 
                                        key={mod.key} 
                                        className="category-card"
                                        style={{
                                          border: isPermitted ? '1px solid var(--border)' : '1px dashed #d1d5db',
                                          backgroundColor: isPermitted ? '#ffffff' : '#f9fafb',
                                          opacity: isPermitted ? 1 : 0.75,
                                          transition: 'all 0.15s ease'
                                        }}
                                      >
                                        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                                            <div style={{
                                              width: '32px',
                                              height: '32px',
                                              borderRadius: '8px',
                                              backgroundColor: isPermitted ? '#e8f2f0' : '#f3f4f6',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              flexShrink: 0
                                            }}>
                                              {mod.icon}
                                            </div>
                                            <div style={{ minWidth: 0 }}>
                                              <div className="card-title" style={{ fontSize: '13.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {mod.label}
                                              </div>
                                              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                                                Route: <code>{mod.route}</code>
                                              </div>
                                            </div>
                                          </div>

                                          <label className="custom-switch">
                                            <input 
                                              type="checkbox" 
                                              checked={isPermitted}
                                              disabled={isSuperAdmin}
                                              onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, mod.key, e.target.checked)}
                                            />
                                            <span className="switch-slider" style={isSuperAdmin ? { cursor: 'not-allowed', opacity: 0.7 } : {}}></span>
                                          </label>
                                        </div>

                                        <p style={{ fontSize: '12px', color: '#4b5563', lineHeight: 1.4, margin: '4px 0 8px 0', minHeight: '32px' }}>
                                          {mod.desc}
                                        </p>

                                        {/* Module-specific granular actions */}
                                        {mod.key === 'salary_payments' && (
                                          <div className="permission-list" style={{ marginTop: 'auto', borderTop: '1px solid #f1f3f5', paddingTop: '8px' }}>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Record & Disburse Payments</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_record_payments !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_record_payments', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Review & Approve Payroll</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_approve_payroll !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_approve_payroll', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Delete Payment Records</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_delete_salary_payments !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_delete_salary_payments', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                          </div>
                                        )}

                                        {mod.key === 'employees' && (
                                          <div className="permission-list" style={{ marginTop: 'auto', borderTop: '1px solid #f1f3f5', paddingTop: '8px' }}>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Create & Edit Staff Contracts</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_manage_employees !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_manage_employees', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                          </div>
                                        )}

                                        {mod.key === 'purchasing' && (
                                          <div className="permission-list" style={{ marginTop: 'auto', borderTop: '1px solid #f1f3f5', paddingTop: '8px' }}>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Create Purchasing Orders</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_create_purchasing !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_create_purchasing', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Receive Deliveries & Invoices</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_receive_purchasing !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_receive_purchasing', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                          </div>
                                        )}

                                        {mod.key === 'attendance' && (
                                          <div className="permission-list" style={{ marginTop: 'auto', borderTop: '1px solid #f1f3f5', paddingTop: '8px' }}>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Shift Schedule Builder</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_manage_schedules !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_manage_schedules', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                            <div className="permission-row">
                                              <span className="permission-label" style={{ fontSize: '11.5px' }}>Approve Leave & Swaps</span>
                                              <label className="custom-switch">
                                                <input 
                                                  type="checkbox" 
                                                  checked={isSuperAdmin || (currentAdminPerms.can_approve_leave !== false && isPermitted)}
                                                  disabled={isSuperAdmin || !isPermitted}
                                                  onChange={(e) => handleAdminPermToggle(selectedAdminUser.id, 'can_approve_leave', e.target.checked)}
                                                />
                                                <span className="switch-slider"></span>
                                              </label>
                                            </div>
                                          </div>
                                        )}

                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #f1f3f5', paddingTop: '8px', marginTop: 'auto' }}>
                                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Status:</span>
                                          <span 
                                            style={{ 
                                              fontSize: '11px', 
                                              fontWeight: 700, 
                                              padding: '2px 8px', 
                                              borderRadius: '10px',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: '4px',
                                              backgroundColor: isPermitted ? '#dcfce7' : '#fee2e2',
                                              color: isPermitted ? '#15803d' : '#b91c1c'
                                            }}
                                          >
                                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isPermitted ? '#22c55e' : '#ef4444' }} />
                                            {isPermitted ? 'PERMITTED' : 'RESTRICTED'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  );
                })()
              ) : (
                <div className="empty-state">
                  <ShieldCheck size={48} style={{ color: '#ced4da', marginBottom: '16px' }} />
                  <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px' }}>
                    Select an Admin User
                  </h3>
                  <p style={{ fontSize: '14px', maxWidth: '300px' }}>
                    Choose an administrator or manager from the left sidebar to configure their Web Admin Portal permissions.
                  </p>
                </div>
              )
            ) : selectedPermission ? (
              <>
                <div className="details-header">
                  <div className="details-title-row">
                    {activeTab === 'department' ? (
                      <Shield size={20} color="var(--primary)" />
                    ) : (
                      <User size={20} color="var(--primary)" />
                    )}
                    <span className="details-title">{selectedPermission.name}</span>
                    <span className="entity-badge configured" style={{ textTransform: 'capitalize' }}>
                      {activeTab} Settings
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => handleToggleAllPermissions(true)}
                      className="quick-action-btn grant"
                      title="Turn ON all permissions for this entity"
                    >
                      <CheckSquare size={13} />
                      Grant All
                    </button>
                    <button
                      onClick={() => handleToggleAllPermissions(false)}
                      className="quick-action-btn revoke"
                      title="Turn OFF all permissions for this entity"
                    >
                      <Square size={13} />
                      Revoke All
                    </button>

                    <div className={`saving-badge ${savingState}`}>
                      {savingState === 'saving' && (
                        <>
                          <Loader2 size={12} className="spin" />
                          <span>Saving...</span>
                        </>
                      )}
                      {savingState === 'saved' && (
                        <>
                          <CheckCircle2 size={12} />
                          <span>Changes Saved</span>
                        </>
                      )}
                      {savingState === 'error' && (
                        <>
                          <AlertCircle size={12} />
                          <span>Error Saving</span>
                        </>
                      )}
                      {savingState === 'idle' && (
                        <>
                          <CheckCircle2 size={12} style={{ opacity: 0.5 }} />
                          <span>Autosaved</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="details-body">
                  <div style={{ padding: '16px 20px 0 20px', display: 'flex', gap: '12px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <Search size={14} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                      <input 
                        type="text"
                        placeholder="Search permissions or modules (e.g. punch, orders, waste, salary, schedule)..."
                        value={permFilterQuery}
                        onChange={(e) => setPermFilterQuery(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '8px 12px 8px 34px',
                          borderRadius: '8px',
                          border: '1px solid var(--border)',
                          fontSize: '13px',
                          backgroundColor: '#ffffff',
                          outline: 'none'
                        }}
                      />
                    </div>
                    {permFilterQuery && (
                      <button 
                        onClick={() => setPermFilterQuery('')}
                        style={{
                          padding: '8px 12px',
                          fontSize: '12px',
                          background: '#e9ecef',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontWeight: 600
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="cards-grid">

                    {/* ══════ POS TERMINAL ACCESS ══════ */}
                    {(!permFilterQuery || 'pos terminal access login cashier'.includes(permFilterQuery.toLowerCase())) && (
                      <div className="category-card" style={{ border: '2px solid #d97706', background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)', gridColumn: '1 / -1' }}>
                        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '20px' }}>🖥️</span>
                            <div>
                              <span className="card-title" style={{ color: '#92400e', fontSize: '14px' }}>POS Terminal Access</span>
                              <div style={{ fontSize: '11px', color: '#b45309', marginTop: '2px', fontWeight: 500 }}>
                                Controls whether this staff member appears in the POS login screen
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              backgroundColor: selectedPermission.can_access_pos ? '#d1fae5' : '#fee2e2',
                              color: selectedPermission.can_access_pos ? '#065f46' : '#991b1b',
                              border: `1px solid ${selectedPermission.can_access_pos ? '#6ee7b7' : '#fca5a5'}`
                            }}>
                              {selectedPermission.can_access_pos ? '✓ POS Enabled' : '✗ POS Disabled'}
                            </span>
                            <label className="custom-switch">
                              <input
                                type="checkbox"
                                checked={!!selectedPermission.can_access_pos}
                                onChange={(e) => handleToggle('can_access_pos', e.target.checked)}
                              />
                              <span className="switch-slider"></span>
                            </label>
                          </div>
                        </div>
                        <div style={{ padding: '8px 0 0 0', fontSize: '12px', color: '#92400e' }}>
                          {selectedPermission.can_access_pos
                            ? '🟢 This user will appear in the POS staff login screen and can sign in with their PIN.'
                            : '🔴 This user is hidden from the POS login screen and cannot sign in to the terminal.'}
                        </div>
                      </div>
                    )}

                    {/* ══════ STANDARD PERMISSIONS ══════ */}
                    {CATEGORIES.map(cat => {
                      const q = permFilterQuery.toLowerCase().trim();
                      const matchingPermissions = q 
                        ? cat.permissions.filter(p => p.label.toLowerCase().includes(q) || cat.title.toLowerCase().includes(q))
                        : cat.permissions;

                      if (matchingPermissions.length === 0) return null;

                      const allEnabled = cat.permissions.every(p => !!selectedPermission[p.key]);
                      const someEnabled = cat.permissions.some(p => !!selectedPermission[p.key]);
                      const activeCount = cat.permissions.filter(p => !!selectedPermission[p.key]).length;

                      return (
                        <div key={cat.id} className="category-card">
                          <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                              {cat.icon}
                              <span className="card-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cat.title}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                              <span 
                                style={{ 
                                  fontSize: '11px', 
                                  fontWeight: 700,
                                  padding: '2px 6px',
                                  borderRadius: '6px',
                                  backgroundColor: allEnabled ? '#dcfce7' : someEnabled ? '#fef3c7' : '#f3f4f6',
                                  color: allEnabled ? '#15803d' : someEnabled ? '#b45309' : '#6b7280'
                                }}
                              >
                                {allEnabled ? 'ALL ON' : someEnabled ? `${activeCount}/${cat.permissions.length}` : 'ALL OFF'}
                              </span>
                              <label className="custom-switch" title={`Toggle all ${cat.title} permissions`}>
                                <input 
                                  type="checkbox" 
                                  checked={allEnabled}
                                  ref={el => { if (el) el.indeterminate = someEnabled && !allEnabled; }}
                                  onChange={(e) => handleToggleCategory(cat.id, e.target.checked)}
                                />
                                <span className="switch-slider"></span>
                              </label>
                            </div>
                          </div>
                          <div className="permission-list">
                            {matchingPermissions.map(perm => (
                              <div className="permission-row" key={perm.key}>
                                <span className="permission-label">{perm.label}</span>
                                <label className="custom-switch">
                                  <input 
                                    type="checkbox" 
                                    checked={!!selectedPermission[perm.key]} 
                                    onChange={(e) => handleToggle(perm.key, e.target.checked)}
                                  />
                                  <span className="switch-slider"></span>
                                </label>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {/* Allowed Departments override list */}
                    {!selectedPermission.can_order_all_departments && (
                      <div className="allowed-depts-card">
                        <div className="card-header">
                          <Sliders size={18} style={{ color: 'var(--primary)' }} />
                          <span className="card-title">Allowed Departments (if not ALL)</span>
                        </div>
                        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '8px', marginBottom: '12px' }}>
                          Select which departments this entity is allowed to place orders for:
                        </p>
                        <div className="chips-container">
                          {departments.map(dept => {
                            const isActive = (selectedPermission.allowed_departments || '')
                              .split(',')
                              .map((d: string) => d.trim())
                              .filter(Boolean)
                              .includes(dept);
                            return (
                              <button
                                key={dept}
                                className={`dept-chip ${isActive ? 'active' : ''}`}
                                onClick={() => handleToggleDept(dept)}
                              >
                                {isActive && <Check size={14} />}
                                {dept}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <Shield size={48} style={{ color: '#ced4da', marginBottom: '16px' }} />
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px' }}>
                  Select an Entity
                </h3>
                <p style={{ fontSize: '14px', maxWidth: '300px' }}>
                  Choose a department or user override from the left sidebar to configure their app permissions.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {passwordModalUser && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px'
          }}
          onClick={() => setPasswordModalUser(null)}
        >
          <div 
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
              border: '1px solid var(--border)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                <Key size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-main)' }}>
                  Web Portal Password
                </h3>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  For {passwordModalUser.name} ({passwordModalUser.role})
                </div>
              </div>
            </div>

            <form onSubmit={handleSavePassword}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#374151', marginBottom: '6px' }}>
                  Login Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="admin@example.com"
                  value={passwordModalEmail}
                  onChange={e => setPasswordModalEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    fontSize: '14px',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#374151', marginBottom: '6px' }}>
                  New Web Portal Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPasswordText ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Min. 6 characters"
                    value={passwordModalPass}
                    onChange={e => setPasswordModalPass(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 38px 9px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      fontSize: '14px',
                      outline: 'none'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswordText(!showPasswordText)}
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
                    {showPasswordText ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  This password allows signing in to the Web Admin Portal with the email above.
                </div>
              </div>

              {passwordMsg && (
                <div 
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    marginBottom: '16px',
                    backgroundColor: passwordMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
                    color: passwordMsg.type === 'success' ? '#15803d' : '#b91c1c',
                    fontWeight: 500
                  }}
                >
                  {passwordMsg.text}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setPasswordModalUser(null)}
                  disabled={passwordSaving}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: '#ffffff',
                    color: 'var(--text-main)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  style={{
                    padding: '9px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: 'var(--primary)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  {passwordSaving && <Loader2 size={14} className="spin" />}
                  {passwordSaving ? 'Saving...' : 'Save Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
