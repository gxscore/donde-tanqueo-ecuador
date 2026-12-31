import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AvailabilityRecord,
  DataSourceType,
  FuelPriceRecord,
  FuelType,
  QueueRecord,
  StationBranch,
  StationSummary,
  UserProfile,
} from '../types';
import { clampString, isValidEcuadorCoordinates, isValidPriceUsd, isValidUrlOrEmpty } from '../utils/validation';
import { sanitizeId } from '../utils/format';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function ensureUserProfile(uid: string, displayName: string, email: string): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return data;
    }
    const profile: UserProfile = {
      uid,
      displayName: clampString(displayName || 'Conductor', 120),
      email: clampString(email, 180),
      role: 'citizen',
      verificationStatus: 'none',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function requestOwnerVerification(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      verificationStatus: 'pending',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function checkIsAdminUser(uid: string, email?: string | null, emailVerified?: boolean): Promise<boolean> {
  if (emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchVerifiedStations(): Promise<StationSummary[]> {
  const path = 'stations';
  try {
    const q = query(collection(db, path), where('verified', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || ''),
        brand: String(data.brand || 'Independiente'),
        address: String(data.address || ''),
        city: String(data.city || ''),
        province: String(data.province || ''),
        lat: Number(data.lat),
        lng: Number(data.lng),
        hours: data.hours ? String(data.hours) : undefined,
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        googlePlaceId: data.googlePlaceId ? String(data.googlePlaceId) : undefined,
        ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
        source: (data.source || 'SOURCE_OFFICIAL') as DataSourceType,
        verified: Boolean(data.verified),
        verificationStatus: data.verificationStatus,
        prices: {},
        availability: {},
        queue: null,
        lastUpdatedIso: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchApprovedFuelData(): Promise<{
  prices: FuelPriceRecord[];
  availability: AvailabilityRecord[];
  queues: QueueRecord[];
}> {
  try {
    const [pricesSnap, availSnap, queuesSnap] = await Promise.all([
      getDocs(query(collection(db, 'fuel_prices'), where('moderationStatus', '==', 'approved'), limit(150))),
      getDocs(query(collection(db, 'availability_reports'), where('moderationStatus', '==', 'approved'), limit(150))),
      getDocs(query(collection(db, 'queue_reports'), where('moderationStatus', '==', 'approved'), limit(150))),
    ]);

    const prices: FuelPriceRecord[] = pricesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        stationId: String(x.stationId),
        stationName: String(x.stationName),
        fuelType: x.fuelType as FuelType,
        pricePerGallon: Number(x.pricePerGallon),
        currency: 'USD',
        source: x.source as DataSourceType,
        verified: Boolean(x.verified),
        moderationStatus: x.moderationStatus,
        reportedByUid: x.reportedByUid,
        createdAtIso: toIso(x.createdAt),
        updatedAtIso: toIso(x.updatedAt),
      };
    });

    const availability: AvailabilityRecord[] = availSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        stationId: String(x.stationId),
        stationName: String(x.stationName),
        fuelType: x.fuelType as FuelType,
        status: x.status,
        source: x.source as DataSourceType,
        verified: Boolean(x.verified),
        moderationStatus: x.moderationStatus,
        note: x.note ? String(x.note) : undefined,
        createdAtIso: toIso(x.createdAt),
      };
    });

    const queues: QueueRecord[] = queuesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        stationId: String(x.stationId),
        stationName: String(x.stationName),
        queueLevel: x.queueLevel,
        waitMinutes: Number(x.waitMinutes),
        source: x.source as DataSourceType,
        moderationStatus: x.moderationStatus,
        note: x.note ? String(x.note) : undefined,
        createdAtIso: toIso(x.createdAt),
      };
    });

    return { prices, availability, queues };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'fuel_prices');
  }
}

export async function fetchOwnerStations(ownerUid: string): Promise<StationSummary[]> {
  const path = 'stations';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', ownerUid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || ''),
        brand: String(data.brand || ''),
        address: String(data.address || ''),
        city: String(data.city || ''),
        province: String(data.province || ''),
        lat: Number(data.lat),
        lng: Number(data.lng),
        hours: data.hours ? String(data.hours) : undefined,
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        ownerUid: String(data.ownerUid),
        source: data.source as DataSourceType,
        verified: Boolean(data.verified),
        verificationStatus: data.verificationStatus,
        prices: {},
        availability: {},
        queue: null,
        lastUpdatedIso: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOwnerStation(input: {
  name: string;
  brand: string;
  address: string;
  city: string;
  province: string;
  lat: number;
  lng: number;
  hours?: string;
  photoUrl?: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Inicia sesión con Google para registrar tu estación.');
  if (!isValidEcuadorCoordinates(input.lat, input.lng)) {
    throw new Error('Las coordenadas deben estar dentro de Ecuador.');
  }
  if (!isValidUrlOrEmpty(input.photoUrl || '')) {
    throw new Error('La URL de fotografía no es válida.');
  }
  const stationId = sanitizeId(`est_${Date.now()}_${uid.slice(0, 6)}`);
  const path = `stations/${stationId}`;
  try {
    await setDoc(doc(db, 'stations', stationId), {
      id: stationId,
      name: clampString(input.name, 160),
      brand: clampString(input.brand, 80),
      address: clampString(input.address, 240),
      city: clampString(input.city, 80),
      province: clampString(input.province, 80),
      lat: input.lat,
      lng: input.lng,
      ...(input.hours?.trim() ? { hours: clampString(input.hours, 160) } : {}),
      ...(input.photoUrl?.trim() ? { photoUrl: clampString(input.photoUrl, 500) } : {}),
      ownerUid: uid,
      source: 'SOURCE_STATION_OWNER',
      verified: false,
      verificationStatus: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return stationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function publishOwnerFuelPrice(input: {
  stationId: string;
  stationName: string;
  fuelType: FuelType;
  pricePerGallon: number;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Debes iniciar sesión.');
  if (!isValidPriceUsd(input.pricePerGallon)) {
    throw new Error('El precio debe estar entre $0.50 y $15.00 USD por galón.');
  }
  const priceId = sanitizeId(`fp_${input.stationId}_${input.fuelType}_${Date.now()}`);
  try {
    await setDoc(doc(db, 'fuel_prices', priceId), {
      id: priceId,
      stationId: sanitizeId(input.stationId),
      stationName: clampString(input.stationName, 160),
      fuelType: input.fuelType,
      pricePerGallon: Number(input.pricePerGallon.toFixed(3)),
      currency: 'USD',
      source: 'SOURCE_STATION_OWNER',
      verified: false,
      moderationStatus: 'approved',
      reportedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `fuel_prices/${priceId}`);
  }
}

export async function publishOwnerAvailability(input: {
  stationId: string;
  stationName: string;
  fuelType: FuelType;
  status: 'available' | 'low' | 'out_of_stock';
  note?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Debes iniciar sesión.');
  const reportId = sanitizeId(`av_${input.stationId}_${input.fuelType}_${Date.now()}`);
  try {
    await setDoc(doc(db, 'availability_reports', reportId), {
      id: reportId,
      stationId: sanitizeId(input.stationId),
      stationName: clampString(input.stationName, 160),
      fuelType: input.fuelType,
      status: input.status,
      source: 'SOURCE_STATION_OWNER',
      verified: false,
      moderationStatus: 'approved',
      ...(input.note?.trim() ? { note: clampString(input.note, 300) } : {}),
      reportedByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `availability_reports/${reportId}`);
  }
}

export async function publishOwnerQueue(input: {
  stationId: string;
  stationName: string;
  queueLevel: 'none' | 'short' | 'medium' | 'long';
  waitMinutes: number;
  note?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Debes iniciar sesión.');
  const reportId = sanitizeId(`qr_${input.stationId}_${Date.now()}`);
  try {
    await setDoc(doc(db, 'queue_reports', reportId), {
      id: reportId,
      stationId: sanitizeId(input.stationId),
      stationName: clampString(input.stationName, 160),
      queueLevel: input.queueLevel,
      waitMinutes: Math.max(0, Math.min(360, Math.round(input.waitMinutes))),
      source: 'SOURCE_STATION_OWNER',
      moderationStatus: 'approved',
      ...(input.note?.trim() ? { note: clampString(input.note, 300) } : {}),
      reportedByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `queue_reports/${reportId}`);
  }
}

export async function fetchOwnerBranches(ownerUid: string): Promise<StationBranch[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'station_branches'), where('ownerUid', '==', ownerUid), limit(50))
    );
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        stationId: String(x.stationId),
        ownerUid: String(x.ownerUid),
        name: String(x.name),
        address: String(x.address),
        managerEmail: x.managerEmail ? String(x.managerEmail) : undefined,
        active: Boolean(x.active),
        createdAtIso: toIso(x.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'station_branches');
  }
}

export async function createOwnerBranch(input: {
  stationId: string;
  name: string;
  address: string;
  managerEmail?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Debes iniciar sesión.');
  const branchId = sanitizeId(`br_${Date.now()}_${uid.slice(0, 5)}`);
  try {
    await setDoc(doc(db, 'station_branches', branchId), {
      id: branchId,
      stationId: sanitizeId(input.stationId),
      ownerUid: uid,
      name: clampString(input.name, 120),
      address: clampString(input.address, 240),
      ...(input.managerEmail?.trim() ? { managerEmail: clampString(input.managerEmail, 180) } : {}),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `station_branches/${branchId}`);
  }
}

export async function fetchUserFavorites(userId: string): Promise<string[]> {
  try {
    const snap = await getDocs(query(collection(db, 'favorites'), where('userId', '==', userId), limit(50)));
    return snap.docs.map((d) => String(d.data().stationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'favorites');
  }
}

export async function toggleFavoriteStation(
  userId: string,
  station: { id: string; name: string; city: string },
  isCurrentlyFavorite: boolean
): Promise<void> {
  const favId = sanitizeId(`fav_${userId}_${station.id}`);
  try {
    if (isCurrentlyFavorite) {
      await deleteDoc(doc(db, 'favorites', favId));
    } else {
      await setDoc(doc(db, 'favorites', favId), {
        userId,
        stationId: sanitizeId(station.id),
        stationName: clampString(station.name, 160),
        city: clampString(station.city || 'Ecuador', 80),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `favorites/${favId}`);
  }
}

export async function fetchAdminOverview() {
  try {
    const [totalStations, verifiedStations, usersCount, pricesCount, allStationsSnap, usersSnap] =
      await Promise.all([
        getCountFromServer(collection(db, 'stations')),
        getCountFromServer(query(collection(db, 'stations'), where('verified', '==', true))),
        getCountFromServer(collection(db, 'users')),
        getCountFromServer(collection(db, 'fuel_prices')),
        getDocs(query(collection(db, 'stations'), limit(50))),
        getDocs(query(collection(db, 'users'), limit(50))),
      ]);

    return {
      counts: {
        totalStations: totalStations.data().count,
        verifiedStations: verifiedStations.data().count,
        users: usersCount.data().count,
        prices: pricesCount.data().count,
      },
      stations: allStationsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          name: String(x.name || ''),
          brand: String(x.brand || ''),
          city: String(x.city || ''),
          province: String(x.province || ''),
          ownerUid: String(x.ownerUid || ''),
          source: String(x.source || 'SOURCE_STATION_OWNER'),
          verified: Boolean(x.verified),
          verificationStatus: String(x.verificationStatus || 'pending'),
          updatedAtIso: toIso(x.updatedAt),
        };
      }),
      users: usersSnap.docs.map((d) => {
        const x = d.data();
        return {
          uid: d.id,
          displayName: String(x.displayName || ''),
          email: String(x.email || ''),
          role: String(x.role || 'citizen'),
          verificationStatus: String(x.verificationStatus || 'none'),
        };
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'stations');
  }
}

export async function adminSetStationVerification(
  stationId: string,
  verified: boolean
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) throw new Error('Sesión de administrador requerida.');
  try {
    await updateDoc(doc(db, 'stations', stationId), {
      verified,
      verificationStatus: verified ? 'verified' : 'rejected',
      updatedAt: serverTimestamp(),
    });
    const logId = sanitizeId(`audit_${Date.now()}`);
    await setDoc(doc(db, 'audit_logs', logId), {
      actorUid,
      action: verified ? 'VERIFY_STATION' : 'REJECT_STATION',
      targetPath: `stations/${stationId}`,
      summary: verified ? `Estación ${stationId} verificada.` : `Estación ${stationId} rechazada.`,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stations/${stationId}`);
  }
}
