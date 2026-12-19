---
title: "Your First Mobile App with React Native and Expo"
description: A tutorial on building a shopping list app with React Native and Expo, complete with local storage and how to run it on your phone.
date: 2026-12-16
thumbnail: /blog/react-native-expo-aplikasi-pertama.webp
---

Already know React and want to build an Android or iOS app? With Expo you can start without installing Android Studio first. We will build a shopping list app whose data stays saved even after the app is closed.

## Goals

Here is what our app can do.

- Add shopping items
- Mark items that have been bought
- Delete items with a confirmation
- Save the list on the device

## Prerequisites

- The latest LTS version of Node.js
- React basics, meaning components, props, `useState`, and `useEffect`
- An Android phone or iPhone with the **Expo Go** app, or an emulator
- Your computer and phone on the same Wi-Fi network

## 1. Create the project

```bash
npx create-expo-app@latest daftar-belanja --template blank-typescript
cd daftar-belanja
npx expo start
```

The terminal will show a QR code. On Android, scan it from the Expo Go app. On iPhone, scan it with the built-in camera. Every time you save a file, the view on your phone updates too.

The `blank-typescript` template only has one screen in `App.tsx`, which is just right for learning. For an app with many screens, you can use Expo Router later.

## 2. Install extra packages

```bash
npx expo install @react-native-async-storage/async-storage react-native-safe-area-context
```

Use `npx expo install`, not `npm install`. This command picks package versions that match your Expo SDK version.

- `async-storage` stores small data on the device
- `safe-area-context` keeps the layout from being covered by the camera notch or navigation buttons

## 3. Learn the basic components

React Native does not use HTML. The equivalents look like this.

| Web | React Native |
| --- | --- |
| `div` | `View` |
| `p`, `span` | `Text` |
| `input` | `TextInput` |
| `button` | `Pressable` |
| long list | `FlatList` |

All text must be inside `Text`. Styling is written as a JavaScript object through `StyleSheet.create`, with flexbox whose default direction is `column`.

## 4. Data types and storage

Create a file `useItems.ts` at the project root. We put everything related to data here.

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

  // the add, toggle, and remove functions come in the next step
  return { items, ready };
}
```

The `ready` flag matters. Without it, the save effect would run first with an empty array and overwrite the old data. If reading fails, `ready` stays `false` so the old data is not overwritten. `AsyncStorage` only stores strings, which is why `JSON.stringify` and `JSON.parse` are used. Do not store tokens or passwords here because they are not encrypted. For that there is `expo-secure-store`.

## 5. Add, toggle, and remove functions

Add these inside `useItems`, before the `return`.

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

State is always updated by creating a new array, just like in React on the web.

## 6. The row component

Create `ItemRow.tsx`.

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

Tap to mark an item, long press to delete it. The `style` prop accepts an array, so extra styles can be applied depending on a condition.

## 7. Put together the main screen

In `App.tsx`, we combine the input, the button, and the `FlatList`. `FlatList` only renders the rows visible on screen, so it is lighter than a `map` inside a `ScrollView`.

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

`keyboardShouldPersistTaps="handled"` makes taps on a row work right away even when the keyboard is open. The delete confirmation uses `Alert.alert`, the operating system's built-in dialog.

## 8. Run and check

```bash
npx tsc --noEmit
npx expo-doctor
npx expo start
```

The first command checks TypeScript types, and the second checks package version compatibility. Try adding a few items, close the app completely, then open it again. The list is still there.

## Full code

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

## Common errors

**The phone cannot connect to the server**. Make sure both are on the same Wi-Fi network and the firewall is not blocking it. The alternative is `npx expo start --tunnel`.

**Expo Go says the project is not compatible**. Expo Go only supports certain SDK versions. Update Expo Go, or align the project with `npx expo install expo@^<SDK version>` and then `npx expo install --fix`.

**`Text strings must be rendered within a <Text> component`**. There is text, or the result of an expression like `0 && ...`, outside `Text`.

**`Unable to resolve module`** after installing a package. Stop the server, then run `npx expo start --clear` to clear the cache.

**The keyboard covers the input**. In this app the input is at the top. If you move it to the bottom, wrap it in `KeyboardAvoidingView`.

## Summary

You have built a mobile app with the basic React Native components, a custom hook for data, local storage, and the built-in dialog. Next, try adding item quantities, a filter for items not yet bought, or make an installable build with EAS Build.

Thanks for stopping by, I hope this helps.

## References

- [Create an Expo project](https://docs.expo.dev/get-started/create-a-project/)
- [Set up your Expo environment](https://docs.expo.dev/get-started/set-up-your-environment/)
- [React Native core components](https://reactnative.dev/docs/components-and-apis)
- [FlatList](https://reactnative.dev/docs/flatlist)
- [AsyncStorage in Expo](https://docs.expo.dev/versions/latest/sdk/async-storage/)
- [EAS Build](https://docs.expo.dev/build/introduction/)
