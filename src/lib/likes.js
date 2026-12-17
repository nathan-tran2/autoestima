// Hearts (saved cars) shared across every card on the page, like Pinterest saves.
import { useEffect, useState } from "react";
import { listSaved, toggleSave } from "./store";

let ids = new Set();
let loadedFor;
const subs = new Set();
const emit = () => subs.forEach((f) => f());

export async function loadLikes(user) {
  const key = user?.id || "guest";
  if (loadedFor === key) return;
  loadedFor = key;
  const list = await listSaved(user).catch(() => []);
  ids = new Set(list.map((x) => x.car?.id ?? x.id));
  emit();
}

export function useLiked(id) {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  }, []);
  return ids.has(id);
}

export async function toggleLike(user, car) {
  const was = ids.has(car.id);
  was ? ids.delete(car.id) : ids.add(car.id);
  emit();
  try {
    const r = await toggleSave(user, car, was);
    if (r?.error) throw r.error;
  } catch {
    was ? ids.add(car.id) : ids.delete(car.id);
    emit();
  }
}

export function useLikedCount() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  }, []);
  return ids.size;
}
