import axios from 'axios';
import { HF_SPACE_URL } from '../config/appConfig';

export let API_BASE =
  import.meta.env.VITE_API_BASE ||
  import.meta.env.VITE_API_URL ||
  'https://voice-shield-hqyg.onrender.com';

if (API_BASE.endsWith('/')) {
  API_BASE = API_BASE.slice(0, -1);
}

const client = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
});

function extractError(error, fallback) {
  if (error.response?.data?.detail) {
    const detail = error.response.data.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map((d) => `${d.loc?.join?.('.') || 'field'}: ${d.msg}`).join(', ');
    }
    return JSON.stringify(detail);
  }
  return error.message || fallback;
}

/**
 * Checks the status of the backend API and returns latency ms.
 */
export async function checkHealth() {
  try {
    const response = await client.get('/health');
    return response.data?.status === 'ok';
  } catch (error) {
    console.warn('Backend health check failed:', error.message);
    return false;
  }
}

export async function pingBackendWithLatency() {
  const start = performance.now();
  try {
    const response = await client.get('/health', { timeout: 12000 });
    const latency = Math.round(performance.now() - start);
    return {
      online: response.data?.status === 'ok',
      latencyMs: latency,
      service: response.data?.service || 'voiceshield',
    };
  } catch (error) {
    return {
      online: false,
      latencyMs: Math.round(performance.now() - start),
      error: error.message || 'Unreachable',
    };
  }
}

export async function checkHfSpaceHealth() {
  const start = performance.now();
  try {
    const res = await fetch(`${HF_SPACE_URL}/`, { method: 'GET', mode: 'no-cors' });
    return {
      online: res.type === 'opaque' || res.ok,
      latencyMs: Math.round(performance.now() - start),
    };
  } catch {
    return { online: false, latencyMs: Math.round(performance.now() - start) };
  }
}

/**
 * Initiates a new call session.
 */
export async function createCall(callerId, receiverId) {
  const response = await client.post('/api/calls/', {
    caller_id: callerId,
    receiver_id: receiverId,
    status: 'started',
  });
  return response.data;
}

/**
 * Submits analytical feature results for an active call.
 */
export async function analyzeCall(callId, features) {
  const response = await client.post(`/api/calls/${callId}/analysis`, {
    call_id: callId,
    deepfake_score: features.deepfakeScore ?? 0.15,
    speaker_similarity: features.speakerSimilarity ?? 0.9,
    prosody_score: features.prosodyScore ?? 0.12,
    context_score: features.contextScore ?? 0.2,
  });
  return response.data;
}

/**
 * Uploads an audio file/blob for offline or live-chunk deepfake/risk analysis.
 */
export async function uploadAudioFile(fileOrBlob, filename = 'chunk.wav') {
  const formData = new FormData();
  formData.append('file', fileOrBlob, fileOrBlob.name || filename);
  const response = await client.post('/api/analysis/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 45000,
  });
  return response.data;
}

/**
 * Community spam check & reporting (mirrors Android Reports API)
 */
export async function checkSpam(phone) {
  const clean = encodeURIComponent(phone);
  const response = await client.get(`/api/reports/check/${clean}`);
  return response.data;
}

export async function reportSpam(reporterUserId, reportedPhone, reason = 'Suspected AI deepfake / scam call') {
  const response = await client.post('/api/reports/report', {
    reporter_user_id: reporterUserId,
    reported_phone: reportedPhone,
    reason,
  });
  return response.data;
}

/**
 * Blockchain Voice Identity endpoints (mirrors Android VoiceIdentityRepository)
 */
export async function registerVoiceIdentity(userId, wavBlob) {
  const formData = new FormData();
  formData.append('user_id', userId);
  formData.append('file', wavBlob, 'voice_identity.wav');
  const response = await client.post('/api/voice/register', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return response.data;
}

export async function getVoiceIdentityStatus(userId) {
  const response = await client.get('/api/voice/status', {
    params: { user_id: userId },
  });
  return response.data;
}

export async function revokeVoiceIdentity(userId) {
  const formData = new FormData();
  formData.append('user_id', userId);
  const response = await client.post('/api/voice/revoke', formData);
  return response.data;
}

export async function verifyVoiceChunk(userId, wavBlob, deepfakeProb = 0.12) {
  const formData = new FormData();
  formData.append('user_id', userId);
  formData.append('deepfake_prob', String(deepfakeProb));
  formData.append('file', wavBlob, 'call_chunk.wav');
  const response = await client.post('/api/voice/verify', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
  });
  return response.data;
}

/**
 * Registers a new user.
 */
export async function registerUser(name, email, phone, password) {
  try {
    const response = await client.post('/api/auth/register', { name, email, phone, password });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Registration failed'), { cause: error });
  }
}

/**
 * Logins a user using name or email, and password.
 */
export async function loginUser(username, password) {
  try {
    const response = await client.post('/api/auth/login', { username, password });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Login failed'), { cause: error });
  }
}

/**
 * Updates user profile details.
 */
export async function updateUserProfile(userId, name, email, phone) {
  try {
    const response = await client.put(`/api/users/${userId}`, { name, email, phone });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Failed to update profile'), { cause: error });
  }
}

/**
 * Fetches user-specific trusted contacts.
 */
export async function getContacts(userId) {
  const response = await client.get(`/api/contacts/?user_id=${userId}`);
  return response.data;
}

/**
 * Adds a trusted contact.
 */
export async function addContact(userId, name, phone, relation) {
  const response = await client.post(`/api/contacts/?user_id=${userId}`, { name, phone, relation });
  return response.data;
}

/**
 * Deletes a trusted contact by ID.
 */
export async function deleteContact(contactId) {
  const response = await client.delete(`/api/contacts/${contactId}`);
  return response.data;
}

/**
 * Synchronizes contacts with Google.
 */
export async function syncGoogleContacts(userId, googleEmail, token) {
  const response = await client.post(`/api/contacts/sync-google?user_id=${userId}`, {
    google_email: googleEmail,
    token,
  });
  return response.data;
}

/**
 * Retrieves alerts/warnings for a specific user.
 */
export async function getUserAlerts(userId) {
  const response = await client.get(`/api/users/${userId}/alerts`);
  return response.data;
}

export async function sendEmailVerification(email, name = '', phone = '', redirectTo = '') {
  try {
    const response = await client.post('/api/auth/send-verification', {
      email,
      name,
      phone,
      redirect_to: redirectTo,
    });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Failed to send verification email'), { cause: error });
  }
}

export async function confirmVerifiedProfile(id, email, name = '', phone = '') {
  try {
    const response = await client.post('/api/auth/confirm-profile', { id, email, name, phone });
    return response.data;
  } catch (error) {
    console.warn('Failed to confirm profile via API:', error.message);
    return null;
  }
}

export async function googleSignIn(accessToken, providerToken = null) {
  try {
    const response = await client.post('/api/auth/google', {
      access_token: accessToken,
      provider_token: providerToken,
    });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Google sign-in failed'), { cause: error });
  }
}

export async function sendPhoneOtp(phone) {
  try {
    const response = await client.post('/api/auth/otp/send', { phone });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Failed to send OTP code'), { cause: error });
  }
}

export async function verifyOtpAndSignUp(name, phone, otp) {
  try {
    const response = await client.post('/api/auth/otp/verify-signup', { name, phone, otp });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Verification and sign-up failed'), { cause: error });
  }
}

export async function verifyPhoneOtp(userId, phone, otp) {
  try {
    const response = await client.post('/api/auth/otp/verify-phone', {
      user_id: userId,
      phone,
      otp,
    });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Failed to verify phone number'), { cause: error });
  }
}

export async function loginWithPhoneOtp(phone, otp) {
  try {
    const response = await client.post('/api/auth/otp/login-phone', { phone, otp });
    return response.data;
  } catch (error) {
    throw new Error(extractError(error, 'Phone login failed'), { cause: error });
  }
}

export default {
  checkHealth,
  pingBackendWithLatency,
  checkHfSpaceHealth,
  createCall,
  analyzeCall,
  uploadAudioFile,
  checkSpam,
  reportSpam,
  registerVoiceIdentity,
  getVoiceIdentityStatus,
  revokeVoiceIdentity,
  verifyVoiceChunk,
  registerUser,
  loginUser,
  updateUserProfile,
  getContacts,
  addContact,
  deleteContact,
  syncGoogleContacts,
  getUserAlerts,
  sendEmailVerification,
  confirmVerifiedProfile,
  googleSignIn,
  sendPhoneOtp,
  verifyOtpAndSignUp,
  verifyPhoneOtp,
  loginWithPhoneOtp,
};
