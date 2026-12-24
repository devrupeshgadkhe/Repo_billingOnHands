export interface FirstRunOwnerCredential {
  username: string;
  passwordHash: string;
  role: string;
}

/**
 * A brand-new blank installation starts with the documented temporary
 * admin/admin123 owner. Replacing that seed credential is safe only while
 * there is exactly one such owner and no business data; real owner accounts
 * must always be changed through authenticated Access Control.
 */
export function canReplaceTemporaryFirstRunOwner(
  users: readonly FirstRunOwnerCredential[],
  hasExistingBusinessData: boolean
): boolean {
  if (hasExistingBusinessData || users.length !== 1) return false;
  const [user] = users;
  return user.username.trim().toLowerCase() === "admin" &&
    user.passwordHash === "admin123" &&
    user.role === "owner";
}
