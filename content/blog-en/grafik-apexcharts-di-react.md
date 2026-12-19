---
title: "Charts in React with ApexCharts, Commonly Used Configuration"
description: Install react-apexcharts, put together options and series, and handle empty data and small screens.
date: 2026-12-16
thumbnail: /blog/grafik-apexcharts-di-react.webp
---

Numbers on a dashboard are easier to understand when they are drawn. ApexCharts provides interactive charts with built-in tooltips and legends, and `react-apexcharts` wraps it into a React component. In this tutorial you will build a small dashboard from scratch.

## What we will build

One page containing the following.

- a donut chart for composition per category;
- a horizontal bar chart for comparison;
- a period selector that updates both charts;
- a special view for empty data, and sizing that adapts to small screens.

There are only two core concepts. `series` holds the numbers, while `options` controls the appearance. If you hold on to this split, almost every example in the ApexCharts documentation is easy to translate into React.

## Prerequisites

- Node.js 20.19 or newer, or 22.12 or newer.
- React and TypeScript basics.

Also check the ApexCharts license before using it in a commercial product, because its latest version has its own terms.

## Setting up the project

```bash
npm create vite@latest grafik-dashboard -- --template react-ts
cd grafik-dashboard
npm install
npm i apexcharts react-apexcharts
```

`apexcharts` is the chart engine, while `react-apexcharts` is the React wrapper. Both must be installed.

Replace the contents of `src/index.css`.

```css
body { margin: 0; padding: 16px; font-family: sans-serif; }
.kisi {
  display: grid; gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr));
}
.kisi > section { min-width: 0; border: 1px solid #ccc; padding: 12px; }
```

`min-width: 0` stops the chart from pushing the grid column wider than the screen.

## 1. Prepare the data

```ts
type Item = { nama: string; jumlah: number };

const DATA: Record<string, Item[]> = {
  "Periode 1": [
    { nama: "Kategori A", jumlah: 42 },
    { nama: "Kategori B", jumlah: 28 },
    { nama: "Kategori C", jumlah: 15 },
  ],
  "Periode 2": [],
};
```

This is sample data. The second period is deliberately empty so you can test the no-data state. Keep the data in its natural shape, a list of objects, then convert it to the shape the chart asks for when it is time to display it.

## 2. Donut chart

```tsx
<Chart
  type="donut"
  height={320}
  series={data.map((d) => d.jumlah)}
  options={{
    labels: data.map((d) => d.nama),
    legend: { position: "bottom" },
  }}
/>
```

For pie and donut charts, `series` is a plain array of numbers and the name of each slice lives in `labels`. The order of the two must match, which is why both are derived from the same array. A donut suits showing parts of a whole with only a few categories. With more than five or six categories, the slices are hard to compare.

## 3. Bar chart

```tsx
<Chart
  type="bar"
  height={320}
  series={[{ name: "Jumlah", data: data.map((d) => d.jumlah) }]}
  options={{
    xaxis: { categories: data.map((d) => d.nama) },
    plotOptions: { bar: { horizontal: true } },
    dataLabels: { enabled: false },
  }}
/>
```

Unlike the donut, `series` on a bar chart is an array of objects, and each object is one group of data. The category names go in `xaxis.categories`, including when the bars are horizontal. Horizontal bars are easier to read when the category names are long.

## 4. Format numbers

```ts
const format = (n: number) => n.toLocaleString("id-ID");

const options = {
  tooltip: { y: { formatter: format } },
};
```

`formatter` is called every time ApexCharts is about to display a value. `toLocaleString("id-ID")` gives thousands separators following Indonesian convention, without an extra library. For rupiah, use `Intl.NumberFormat` with `style: "currency"` and `currency: "IDR"`.

## 5. Handle empty data

```tsx
if (!data.some((d) => d.jumlah > 0)) return <p>Belum ada data.</p>;
```

A donut with an empty `series`, or with all zeros, only produces blank space that looks like a bug. A clear message helps more. For data from a server, also tell three states apart, which are loading, failed, and truly empty.

## 6. Adapt for small screens

```ts
responsive: [{ breakpoint: 640, options: { chart: { height: 260 } } }]
```

The chart width follows its container automatically. The `responsive` option overrides part of the configuration when the screen width is below the `breakpoint`, for example to reduce the height or move the legend.

## Full component

Fill `src/App.tsx`.

```tsx
import { useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";

type Item = { nama: string; jumlah: number };

const DATA: Record<string, Item[]> = {
  "Periode 1": [
    { nama: "Kategori A", jumlah: 42 },
    { nama: "Kategori B", jumlah: 28 },
    { nama: "Kategori C", jumlah: 15 },
  ],
  "Periode 2": [],
};

const format = (n: number) => n.toLocaleString("id-ID");

function Grafik({ data }: { data: Item[] }) {
  const { donat, batang } = useMemo(() => {
    const nama = data.map((d) => d.nama);
    const dasar: ApexOptions = {
      tooltip: { y: { formatter: format } },
      responsive: [{ breakpoint: 640, options: { chart: { height: 260 } } }],
    };
    const donat: ApexOptions = { ...dasar, labels: nama, legend: { position: "bottom" } };
    const batang: ApexOptions = {
      ...dasar,
      xaxis: { categories: nama },
      plotOptions: { bar: { horizontal: true } },
      dataLabels: { enabled: false },
    };
    return { donat, batang };
  }, [data]);

  if (!data.some((d) => d.jumlah > 0)) return <p>Belum ada data.</p>;

  const angka = data.map((d) => d.jumlah);

  return (
    <div className="kisi">
      <section>
        <h2>Komposisi</h2>
        <Chart type="donut" height={320} series={angka} options={donat} />
      </section>
      <section>
        <h2>Perbandingan</h2>
        <Chart type="bar" height={320} series={[{ name: "Jumlah", data: angka }]} options={batang} />
      </section>
    </div>
  );
}

export default function App() {
  const [periode, setPeriode] = useState("Periode 1");

  return (
    <main>
      <select value={periode} onChange={(e) => setPeriode(e.target.value)}>
        {Object.keys(DATA).map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <Grafik data={DATA[periode]} />
    </main>
  );
}
```

Run it with `npm run dev`. When the period changes, the `series` and `options` props change and the wrapper updates the chart. You don't need to call an update method yourself. `useMemo` keeps the `options` object the same as long as the data doesn't change, so other renders don't trigger a pointless chart update.

## Common errors

**The chart doesn't show and the console mentions a `series` problem.** The shape of `series` doesn't fit the chart type. Donut and pie use `number[]`, while bar and line use an array of objects containing `data`.

**The category labels don't change when the data changes.** You mutated the contents of the old `options` object. Create a new object, don't mutate.

**`window is not defined` in Next.js.** Load it with `dynamic(() => import("react-apexcharts"), { ssr: false })` inside a Client Component.

**The chart spills out of its card.** The grid or flex item hasn't been given `min-width: 0`.

**Numbers show up as strings or the order looks odd.** The API sends numbers as text. Convert them with `Number()` before putting them in `series`.

## Summary

Keep the numbers in `series` and the appearance in `options`, pick the chart shape based on the question it answers, format numbers for the locale, and always prepare a view for empty data. As a next step, replace the `DATA` object with an API response and add loading and failed states.

## References

- [ApexCharts, React](https://apexcharts.com/docs/react-charts/)
- [ApexCharts, chart options](https://apexcharts.com/docs/options/chart/)
- [ApexCharts, xaxis options](https://apexcharts.com/docs/options/xaxis/)
- [react-apexcharts on GitHub](https://github.com/apexcharts/react-apexcharts)
- [MDN, Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat)
- [React, useMemo](https://react.dev/reference/react/useMemo)
