---
title: "Aplikasi Mobile Pertama dengan React Native dan Expo"
description: Tutorial membuat aplikasi daftar belanja dengan React Native dan Expo, lengkap dengan penyimpanan lokal dan cara menjalankannya di HP.
date: 2026-12-16
thumbnail: /blog/react-native-expo-aplikasi-pertama.webp
---

Sudah bisa React dan ingin membuat aplikasi Android atau iOS? Dengan Expo kamu bisa memulainya tanpa memasang Android Studio di awal. Kita akan membuat aplikasi daftar belanja yang datanya tetap tersimpan walau aplikasinya ditutup.

## Tujuan

Aplikasi kita bisa:

- Menambah barang belanjaan
- Menandai barang yang sudah dibeli
- Menghapus barang dengan konfirmasi
- Menyimpan daftar di perangkat

## Prasyarat

- Node.js versi LTS terbaru
- Dasar React: komponen, props, `useState`, dan `useEffect`
- HP Android atau iPhone dengan aplikasi **Expo Go**, atau emulator
- Komputer dan HP berada di jaringan Wi-Fi yang sama

## Langkah 1: Buat proyek

```bash
npx create-expo-app@latest daftar-belanja --template blank-typescript
cd daftar-belanja
npx expo start
```

Terminal akan menampilkan kode QR. Di Android, pindai dari aplikasi Expo Go. Di iPhone, pindai dengan kamera bawaan. Setiap kali kamu menyimpan file, tampilan di HP ikut diperbarui.

Template `blank-typescript` hanya berisi satu layar di `App.tsx`, pas untuk belajar. Untuk aplikasi dengan banyak layar, nantinya kamu bisa memakai Expo Router.

## Langkah 2: Pasang paket tambahan

```bash
npx expo install @react-native-async-storage/async-storage react-native-safe-area-context
```

Gunakan `npx expo install`, bukan `npm install`. Perintah ini memilih versi paket yang cocok dengan versi Expo SDK kamu.

- `async-storage` menyimpan data kecil di perangkat
- `safe-area-context` menjaga tampilan tidak tertutup poni kamera atau tombol navigasi

## Langkah 3: Kenali komponen dasar

React Native tidak memakai HTML. Padanannya seperti ini:

| Web | React Native |
| --- | --- |
| `div` | `View` |
| `p`, `span` | `Text` |
| `input` | `TextInput` |
| `button` | `Pressable` |
| daftar panjang | `FlatList` |

Semua teks wajib berada di dalam `Text`. Styling ditulis sebagai objek JavaScript lewat `StyleSheet.create`, dengan flexbox yang arah bawaannya `column`.

## Langkah 4: Tipe data dan penyimpanan

Buat file `useItems.ts` di root proyek. Semua urusan data kita taruh di sini.

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

export type Item = { id: string; name: string; bought: boolean };

const KEY = "shopping-items";

export function useItems() {
  const [items, setItems] = useState<Item[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setItems(JSON.parse(raw));
        setReady(true);
      })
      .catch(console.warn);
  }, []);

  useEffect(() => {
    if (ready) {
      AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(console.warn);
    }
  }, [items, ready]);

  // fungsi add, toggle, dan remove ada di langkah berikutnya
  return { items, ready };
}
```

Penanda `ready` penting. Tanpa itu, efek penyimpanan akan jalan lebih dulu dengan array kosong dan menimpa data lama. Kalau pembacaan gagal, `ready` tetap `false` sehingga data lama tidak tertimpa. `AsyncStorage` hanya menyimpan string, makanya dipakai `JSON.stringify` dan `JSON.parse`. Jangan simpan token atau kata sandi di sini karena tidak terenkripsi. Untuk itu ada `expo-secure-store`.

## Langkah 5: Fungsi tambah, tandai, hapus

Tambahkan di dalam `useItems`, sebelum `return`:

```ts
function add(name: string) {
  const clean = name.trim();
  if (!clean) return;
  setItems((current) => [
    { id: Date.now().toString(), name: clean, bought: false },
    ...current,
  ]);
}

function toggle(id: string) {
  setItems((current) =>
    current.map((item) =>
      item.id === id ? { ...item, bought: !item.bought } : item,
    ),
  );
}

function remove(id: string) {
  setItems((current) => current.filter((item) => item.id !== id));
}

return { items, ready, add, toggle, remove };
```

State selalu diperbarui dengan membuat array baru, sama seperti di React web.

## Langkah 6: Komponen baris

Buat `ItemRow.tsx`:

```tsx
import { Pressable, StyleSheet, Text } from "react-native";
import type { Item } from "./useItems";

type Props = {
  item: Item;
  onToggle: () => void;
  onDelete: () => void;
};

export function ItemRow({ item, onToggle, onDelete }: Props) {
  return (
    <Pressable
      style={styles.row}
      onPress={onToggle}
      onLongPress={onDelete}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.bought }}
    >
      <Text style={[styles.text, item.bought && styles.bought]}>
        {item.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { padding: 16, borderBottomWidth: 1, borderColor: "#ddd" },
  text: { fontSize: 16 },
  bought: { textDecorationLine: "line-through", color: "#888" },
});
```

Ketuk untuk menandai, tekan lama untuk menghapus. Properti `style` menerima array, sehingga gaya tambahan bisa dipasang sesuai kondisi.

## Langkah 7: Susun layar utama

Di `App.tsx`, kita gabungkan input, tombol, dan `FlatList`. `FlatList` hanya merender baris yang terlihat di layar, jadi lebih ringan daripada `map` di dalam `ScrollView`.

```tsx
<FlatList
  data={items}
  keyExtractor={(item) => item.id}
  keyboardShouldPersistTaps="handled"
  ListEmptyComponent={<Text style={styles.empty}>Belum ada barang.</Text>}
  renderItem={({ item }) => (
    <ItemRow
      item={item}
      onToggle={() => toggle(item.id)}
      onDelete={() => confirmDelete(item)}
    />
  )}
/>
```

`keyboardShouldPersistTaps="handled"` membuat ketukan pada baris langsung bekerja walau keyboard sedang terbuka. Konfirmasi hapus memakai `Alert.alert`, dialog bawaan sistem operasi.

## Langkah 8: Jalankan dan periksa

```bash
npx tsc --noEmit
npx expo-doctor
npx expo start
```

Perintah pertama memeriksa tipe TypeScript, yang kedua memeriksa kecocokan versi paket. Coba tambahkan beberapa barang, tutup aplikasi sepenuhnya, lalu buka lagi. Daftarnya masih ada.

## Kode lengkap

`useItems.ts`

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

export type Item = { id: string; name: string; bought: boolean };

const KEY = "shopping-items";

export function useItems() {
  const [items, setItems] = useState<Item[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setItems(JSON.parse(raw));
        setReady(true);
      })
      .catch(console.warn);
  }, []);

  useEffect(() => {
    if (ready) {
      AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(console.warn);
    }
  }, [items, ready]);

  function add(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setItems((current) => [
      { id: Date.now().toString(), name: clean, bought: false },
      ...current,
    ]);
  }

  function toggle(id: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, bought: !item.bought } : item,
      ),
    );
  }

  function remove(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return { items, ready, add, toggle, remove };
}
```

`ItemRow.tsx`

```tsx
import { Pressable, StyleSheet, Text } from "react-native";
import type { Item } from "./useItems";

type Props = {
  item: Item;
  onToggle: () => void;
  onDelete: () => void;
};

export function ItemRow({ item, onToggle, onDelete }: Props) {
  return (
    <Pressable
      style={styles.row}
      onPress={onToggle}
      onLongPress={onDelete}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.bought }}
    >
      <Text style={[styles.text, item.bought && styles.bought]}>
        {item.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { padding: 16, borderBottomWidth: 1, borderColor: "#ddd" },
  text: { fontSize: 16 },
  bought: { textDecorationLine: "line-through", color: "#888" },
});
```

`App.tsx`

```tsx
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ItemRow } from "./ItemRow";
import { useItems, type Item } from "./useItems";

export default function App() {
  const { items, ready, add, toggle, remove } = useItems();
  const [name, setName] = useState("");

  function submit() {
    add(name);
    setName("");
  }

  function confirmDelete(item: Item) {
    Alert.alert("Hapus barang", `Hapus "${item.name}"?`, [
      { text: "Batal", style: "cancel" },
      { text: "Hapus", style: "destructive", onPress: () => remove(item.id) },
    ]);
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>Daftar Belanja</Text>
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            placeholder="Nama barang"
            returnKeyType="done"
            editable={ready}
          />
          <Pressable
            style={styles.button}
            onPress={submit}
            disabled={!ready}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>Tambah</Text>
          </Pressable>
        </View>

        {ready ? (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.empty}>Belum ada barang.</Text>
            }
            renderItem={({ item }) => (
              <ItemRow
                item={item}
                onToggle={() => toggle(item.id)}
                onDelete={() => confirmDelete(item)}
              />
            )}
          />
        ) : (
          <ActivityIndicator />
        )}
        <StatusBar style="dark" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, backgroundColor: "#fff" },
  title: { fontSize: 24, fontWeight: "bold", marginBottom: 12 },
  form: { flexDirection: "row", gap: 8, marginBottom: 12 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  button: {
    backgroundColor: "#1f6feb",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonText: { color: "#fff", fontWeight: "bold" },
  empty: { textAlign: "center", color: "#888", marginTop: 32 },
});
```

## Error yang sering muncul

**HP tidak bisa terhubung ke server**. Pastikan satu jaringan Wi-Fi dan firewall tidak memblokir. Alternatifnya `npx expo start --tunnel`.

**Expo Go menyatakan proyek tidak kompatibel**. Expo Go hanya mendukung versi SDK tertentu. Perbarui Expo Go, atau sesuaikan proyek dengan `npx expo install expo@^<versi SDK>` lalu `npx expo install --fix`.

**`Text strings must be rendered within a <Text> component`**. Ada teks, atau hasil ekspresi seperti `0 && ...`, yang berada di luar `Text`.

**`Unable to resolve module`** setelah memasang paket. Hentikan server, lalu jalankan `npx expo start --clear` untuk membersihkan cache.

**Keyboard menutupi input**. Pada aplikasi ini input diletakkan di atas. Kalau kamu memindahkannya ke bawah, bungkus dengan `KeyboardAvoidingView`.

## Ringkasan

Kamu sudah membuat aplikasi mobile dengan komponen dasar React Native, custom hook untuk data, penyimpanan lokal, dan dialog bawaan. Selanjutnya coba tambahkan jumlah barang, filter yang belum dibeli, atau buat build yang bisa dipasang dengan EAS Build.

Terima kasih sudah mampir, semoga bermanfaat.

## Referensi

- [Membuat proyek Expo](https://docs.expo.dev/get-started/create-a-project/)
- [Menyiapkan lingkungan Expo](https://docs.expo.dev/get-started/set-up-your-environment/)
- [Komponen inti React Native](https://reactnative.dev/docs/components-and-apis)
- [FlatList](https://reactnative.dev/docs/flatlist)
- [AsyncStorage di Expo](https://docs.expo.dev/versions/latest/sdk/async-storage/)
- [EAS Build](https://docs.expo.dev/build/introduction/)
