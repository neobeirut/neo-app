// FLOW POS — Staff Meal Category Detection & Employee Directory Service
import { supabase, getGlobalRestaurantId } from '../../api/supabase';

export interface StaffMealEmployee {
  id: string;
  name: string;
  position?: string | null;
  department?: string | null;
  branch?: string | null;
  phone?: string | null;
  source: 'employees' | 'users';
}

/**
 * Normalizes a category or screen name and checks if it represents the Staff / Staff Meal category.
 * Matches "Staff", "Staff Meal", "Staff Meals", "Staff Drinks", "staff-meal", "staff_meal", etc.
 */
export function isStaffMealCategoryName(name?: string | null): boolean {
  if (!name) return false;
  const normalized = String(name)
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
  return (
    normalized === 'staff' ||
    normalized.startsWith('staff ') ||
    normalized.includes('staff meal')
  );
}

/**
 * Checks whether a catalog product belongs to the Staff / Staff Meal category.
 */
export function isStaffMealProduct(
  product: any,
  categories?: Array<{ id?: any; name?: string }>,
  activeScreenName?: string | null
): boolean {
  if (!product) return false;
  if (product.is_staff_meal === true) return true;
  if (isStaffMealCategoryName(product.category_name || product.category)) return true;
  if (activeScreenName && isStaffMealCategoryName(activeScreenName)) return true;

  if (product.category_id !== undefined && product.category_id !== null && Array.isArray(categories)) {
    const matchedCat = categories.find(c => String(c.id) === String(product.category_id));
    if (matchedCat && isStaffMealCategoryName(matchedCat.name)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a ticket line item belongs to the Staff Meal category.
 */
export function isStaffMealTicketItem(
  item: any,
  products?: any[],
  categories?: Array<{ id?: any; name?: string }>
): boolean {
  if (!item || item.isHoldSeparator || String(item.name || '').toUpperCase() === 'HOLD') {
    return false;
  }
  if (item.is_staff_meal === true) return true;
  if (isStaffMealCategoryName(item.category_name)) return true;

  if (Array.isArray(products) && products.length > 0) {
    const itemProdId = item.product_id ?? item.id;
    let matchedProd = itemProdId !== undefined && itemProdId !== null
      ? products.find(p => String(p.id) === String(itemProdId) || String(p.master_product_id) === String(itemProdId))
      : undefined;

    if (!matchedProd && item.name) {
      const itemNameLower = String(item.name).trim().toLowerCase();
      matchedProd = products.find(p => String(p.name || '').trim().toLowerCase() === itemNameLower);
    }

    if (matchedProd && isStaffMealProduct(matchedProd, categories)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns true if any item in the ticket belongs to the Staff Meal category.
 */
export function hasStaffMealItems(
  items: any[],
  products?: any[],
  categories?: Array<{ id?: any; name?: string }>
): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some(item => isStaffMealTicketItem(item, products, categories));
}

const INACTIVE_STATUSES = new Set(['inactive', 'terminated', 'resigned', 'fired', 'archived', 'deleted', 'disabled']);

/**
 * Fetches active employees for Staff Meal customer selection.
 * Primary source: `employees` table (HR directory).
 * Fallback source: active `users` table if `employees` returns no records.
 */
export async function fetchStaffMealEmployees(
  restaurantId?: string | null
): Promise<StaffMealEmployee[]> {
  const rid = restaurantId || getGlobalRestaurantId();

  try {
    let empQuery = supabase
      .from('employees')
      .select('*')
      .order('first_name', { ascending: true });
    if (rid) {
      empQuery = empQuery.eq('restaurant_id', rid);
    }

    let { data: empRows, error: empErr } = await empQuery;

    // Retry without restaurant_id filter if scoped query returned empty or errored on missing column
    if ((empErr || !empRows || empRows.length === 0) && rid) {
      const fallbackEmp = await supabase
        .from('employees')
        .select('*')
        .order('first_name', { ascending: true });
      if (!fallbackEmp.error && fallbackEmp.data && fallbackEmp.data.length > 0) {
        empRows = fallbackEmp.data;
        empErr = null;
      }
    }

    if (!empErr && Array.isArray(empRows) && empRows.length > 0) {
      const seen = new Set<string>();
      const list: StaffMealEmployee[] = [];

      for (const row of empRows) {
        if (row.is_active === false) continue;
        const statusStr = String(row.status || '').trim().toLowerCase();
        if (statusStr && INACTIVE_STATUSES.has(statusStr)) continue;

        const fullName = [row.first_name, row.last_name]
          .filter(Boolean)
          .join(' ')
          .trim() || String(row.full_name || row.name || '').trim();

        if (!fullName) continue;
        const dedupeKey = fullName.toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        list.push({
          id: String(row.employee_id || row.id || dedupeKey),
          name: fullName,
          position: row.position || row.job_title || row.role || null,
          department: row.department || null,
          branch: row.branch || null,
          phone: row.phone || row.phone_number || row.mobile || null,
          source: 'employees',
        });
      }

      if (list.length > 0) {
        return list.sort((a, b) => a.name.localeCompare(b.name));
      }
    }
  } catch (err) {
    console.warn('[staffMealService] Failed to query employees table, falling back to users:', err);
  }

  // Fallback to active POS users if employees table is empty or unavailable
  try {
    let userQuery = supabase
      .from('users')
      .select('id, name, display_name, role, branch, is_active, restaurant_id')
      .eq('is_active', true)
      .order('name', { ascending: true });
    if (rid) {
      userQuery = userQuery.eq('restaurant_id', rid);
    }
    let { data: userRows, error: userErr } = await userQuery;
    if ((userErr || !userRows || userRows.length === 0) && rid) {
      const fb = await supabase
        .from('users')
        .select('id, name, display_name, role, branch, is_active')
        .eq('is_active', true)
        .order('name', { ascending: true });
      userRows = fb.data || [];
    }

    const seen = new Set<string>();
    const list: StaffMealEmployee[] = [];
    for (const u of userRows || []) {
      if (u.is_active === false) continue;
      const displayName = String(u.display_name || u.name || '').trim();
      if (!displayName) continue;
      const key = displayName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: String(u.id),
        name: displayName,
        position: u.role || 'Staff',
        department: null,
        branch: u.branch || null,
        phone: null,
        source: 'users',
      });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('[staffMealService] Failed to query users fallback:', err);
    return [];
  }
}
