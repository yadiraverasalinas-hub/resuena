import { collection, doc, limit, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore'
import { auth, firestore } from './firebase.js'
import { restoreDetection } from './audio/detections.js'

function detections(uid) {
  return collection(firestore, 'users', uid, 'detections')
}

export async function saveCloudDetection(uid, detection) {
  if (!uid || auth?.currentUser?.uid !== uid || detection.source !== 'gemini') return
  const { id, type, detectedAt, durationMs, context, confidence } = detection
  await setDoc(doc(detections(uid), id), { type, detectedAt, durationMs, context, confidence })
}

export function watchCloudHistory(uid, onHistory, onError) {
  const newest = query(detections(uid), orderBy('detectedAt', 'desc'), limit(100))
  return onSnapshot(newest, snapshot => {
    onHistory(snapshot.docs.map(entry => restoreDetection({
      ...entry.data(),
      id: entry.id,
      source: 'gemini',
    })).filter(Boolean))
  }, onError)
}
