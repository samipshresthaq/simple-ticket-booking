const USER_ID_KEY = 'app_user_id';

/**
 * Retrieves the existing user ID from localStorage,
 * or generates, stores, and returns a new one if none exists.
 */
export function getUserId() {
  let userId = localStorage.getItem(USER_ID_KEY);

  if (!userId) {
    userId = crypto.randomUUID();
    setUserId(userId);
  }

  return userId;
}

/**
 * Stores a specific user ID in localStorage.
 */
export function setUserId(userId: string) {
  localStorage.setItem(USER_ID_KEY, userId);
}