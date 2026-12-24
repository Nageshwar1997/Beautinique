// A Customer home mock (D-475): how the tokens and the motion presets feel on a real page. It lives
// only in this playground; the real components start in an app's screen first (CR-25).
import {
  PlaygroundShell,
  usePlaygroundSettings,
} from '@beautinique/frontend-test-utils/playground';
import { formatMoney, paise } from '@beautinique/shared-money';
import { LazyMotion, MotionConfig, domAnimation, m, stagger, type Variants } from 'motion/react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { motionPreset, type MotionPreset } from '../src/index.ts';
import { PAGES, TITLE } from './pages.ts';
import './styles.css';

type Tone = 'brand' | 'secondary' | 'accent' | 'success' | 'info' | 'warning' | 'error' | 'neutral';

interface Product {
  id: string;
  name: string;
  detail: string;
  price: number;
  mrp?: number;
  rating: number;
  reviews: number;
  tone: Tone;
  badge?: 'Bestseller' | 'New';
}

const PRODUCTS: readonly Product[] = [
  {
    id: 'lipstick',
    name: 'Velvet Matte Lipstick',
    detail: 'Ruby Rush · 4.2 g',
    price: 59_900,
    mrp: 79_900,
    rating: 4.6,
    reviews: 1284,
    tone: 'brand',
    badge: 'Bestseller',
  },
  {
    id: 'skin-tint',
    name: 'Dewy Skin Tint SPF 30',
    detail: 'Medium 03 · 30 ml',
    price: 89_900,
    rating: 4.4,
    reviews: 642,
    tone: 'accent',
    badge: 'New',
  },
  {
    id: 'serum',
    name: 'Niacinamide 10% Serum',
    detail: '30 ml',
    price: 64_900,
    mrp: 69_900,
    rating: 4.7,
    reviews: 2310,
    tone: 'success',
  },
  {
    id: 'kajal',
    name: 'Kohl Kajal',
    detail: 'Jet Black · 0.35 g',
    price: 24_900,
    rating: 4.5,
    reviews: 5118,
    tone: 'neutral',
    badge: 'Bestseller',
  },
  {
    id: 'mist',
    name: 'Rose Water Mist',
    detail: '100 ml',
    price: 34_900,
    mrp: 39_900,
    rating: 4.3,
    reviews: 871,
    tone: 'secondary',
  },
  {
    id: 'mascara',
    name: 'Lash Lift Mascara',
    detail: 'Black · 8 ml',
    price: 49_900,
    rating: 4.6,
    reviews: 1032,
    tone: 'info',
  },
  {
    id: 'cream',
    name: 'Vitamin C Glow Cream',
    detail: '50 g',
    price: 79_900,
    mrp: 99_900,
    rating: 4.2,
    reviews: 458,
    tone: 'warning',
  },
  {
    id: 'lacquer',
    name: 'Satin Nail Lacquer',
    detail: 'Coral Bloom · 9 ml',
    price: 19_900,
    rating: 4.4,
    reviews: 390,
    tone: 'error',
    badge: 'New',
  },
];

const CATEGORIES = ['Makeup', 'Skin care', 'Hair', 'Fragrance', 'Bath & body', 'Men'] as const;

// Whole class names, so Tailwind finds them: the soft "photo" of a product and its bottle.
const TONE_CLASSES: Readonly<Record<Tone, readonly [photo: string, bottle: string]>> = {
  brand: ['bg-brand-subtle', 'bg-brand/45'],
  secondary: ['bg-secondary-subtle', 'bg-secondary/45'],
  accent: ['bg-accent-subtle', 'bg-accent/60'],
  success: ['bg-success-subtle', 'bg-success/45'],
  info: ['bg-info-subtle', 'bg-info/45'],
  warning: ['bg-warning-subtle', 'bg-warning/60'],
  error: ['bg-error-subtle', 'bg-error/45'],
  neutral: ['bg-neutral-subtle', 'bg-neutral/45'],
};

const BADGE_CLASSES = {
  Bestseller: 'bg-accent text-accent-foreground',
  New: 'bg-brand text-brand-foreground',
} as const;

const count = new Intl.NumberFormat('en-IN');
const STAR =
  '[clip-path:polygon(50%_0%,61%_35%,98%_35%,68%_57%,79%_91%,50%_70%,21%_91%,32%_57%,2%_35%,39%_35%)]';
const ON_GRADIENT_FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:rgb(var(--gradient-foreground-rgb))]';

function rise(preset: MotionPreset): Variants {
  return {
    hidden: { opacity: 0, y: preset.rise },
    shown: { opacity: 1, y: 0, transition: preset.enter },
  };
}

// The children of a list appear one after another, `factor` times the preset's gap apart.
function oneByOne(preset: MotionPreset, factor = 1): Variants {
  return { hidden: {}, shown: { transition: { delayChildren: stagger(preset.stagger * factor) } } };
}

function PromoStrip() {
  return (
    <p className="bg-surface-inverse px-gutter py-2 text-center text-sm text-foreground-inverse">
      Free delivery on orders above {formatMoney(paise(49_900))}.{' '}
      <a
        href="#offers"
        className="rounded-xs font-semibold text-brand-text-inverse underline underline-offset-4 focus-visible:focus-ring-inverse"
      >
        See offers
      </a>
    </p>
  );
}

function SiteHeader({ cartCount, preset }: { cartCount: number; preset: MotionPreset }) {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-page items-center gap-6 px-gutter">
        <a
          href="#top"
          className="rounded-xs font-display text-2xl font-semibold text-brand-text focus-visible:focus-ring"
        >
          Beautinique
        </a>
        <nav aria-label="Categories" className="hidden xl:block">
          <ul className="flex gap-6 text-sm font-medium">
            {CATEGORIES.map((category) => (
              <li key={category}>
                <a
                  href="#products"
                  className="rounded-xs whitespace-nowrap transition-colors duration-fast hover:text-brand-text focus-visible:focus-ring"
                >
                  {category}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ms-auto flex items-center gap-3">
          <label htmlFor="search" className="sr-only">
            Search products
          </label>
          <input
            id="search"
            type="search"
            className="hidden h-11 w-56 rounded-full border border-border-strong bg-surface px-4 text-sm focus-visible:focus-ring md:block xl:w-72"
          />
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-border-strong px-4 text-sm font-semibold transition-colors duration-fast hover:bg-surface-muted focus-visible:focus-ring"
          >
            Cart
            <m.span
              key={cartCount}
              initial={{ scale: 1.35 }}
              animate={{ scale: 1 }}
              transition={preset.pop}
              className="inline-flex min-w-6 justify-center rounded-full bg-brand px-1.5 text-xs text-brand-foreground tabular-nums"
            >
              {cartCount}
            </m.span>
            <span className="sr-only">items</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function Hero({ preset }: { preset: MotionPreset }) {
  const item = rise(preset);
  return (
    <section aria-labelledby="hero-title" className="bg-brand-gradient">
      <div className="mx-auto grid max-w-page items-center gap-12 px-gutter py-section lg:grid-cols-[3fr_2fr]">
        <m.div initial="hidden" animate="shown" variants={oneByOne(preset, 3)}>
          <m.p variants={item} className="text-sm font-semibold uppercase">
            The new season edit
          </m.p>
          <m.h1
            id="hero-title"
            variants={item}
            className="mt-3 font-display text-7xl font-semibold text-balance"
          >
            Glow that lasts all day
          </m.h1>
          <m.p variants={item} className="mt-5 max-w-reading text-lg">
            Long-wear lip colours, skin tints and serums, picked by our beauty editors and delivered
            the next day.
          </m.p>
          <m.div variants={item} className="mt-8 flex flex-wrap gap-3">
            <a
              href="#products"
              className={`inline-flex h-12 items-center rounded-full bg-surface px-6 font-semibold text-brand-text shadow-md transition-transform duration-fast ease-standard hover:-translate-y-0.5 ${ON_GRADIENT_FOCUS}`}
            >
              Shop new arrivals
            </a>
            <a
              href="#categories"
              className={`inline-flex h-12 items-center rounded-full border-2 border-current px-6 font-semibold transition-colors duration-fast hover:bg-surface/10 ${ON_GRADIENT_FOCUS}`}
            >
              Explore categories
            </a>
          </m.div>
        </m.div>
        <m.div
          aria-hidden="true"
          initial="hidden"
          animate="shown"
          variants={oneByOne(preset, 4)}
          className="hidden grid-cols-2 gap-4 lg:grid"
        >
          {(['h-56', 'h-40 self-end', 'h-40', 'h-56'] as const).map((size, index) => (
            <m.div
              key={size + String(index)}
              variants={item}
              className={`${size} flex items-end justify-center rounded-2xl bg-surface/15 pb-6 shadow-lg`}
            >
              <span className="h-2/5 w-1/4 rounded-t-full rounded-b-lg bg-surface/40" />
            </m.div>
          ))}
        </m.div>
      </div>
    </section>
  );
}

function Categories({ preset }: { preset: MotionPreset }) {
  const item = rise(preset);
  return (
    <section
      id="categories"
      aria-labelledby="categories-title"
      className="mx-auto max-w-page px-gutter py-section pb-0"
    >
      <h2 id="categories-title" className="font-display text-3xl font-semibold">
        Shop by category
      </h2>
      <m.ul
        initial={preset.reveal ? 'hidden' : false}
        whileInView="shown"
        viewport={{ once: true, amount: 0.5 }}
        variants={oneByOne(preset)}
        className="mt-6 flex flex-wrap gap-3"
      >
        {CATEGORIES.map((category) => (
          <m.li key={category} variants={item}>
            <a
              href="#products"
              className="inline-flex h-11 items-center rounded-full bg-brand-subtle px-5 text-sm font-semibold text-brand-subtle-foreground transition-colors duration-fast hover:bg-brand hover:text-brand-foreground focus-visible:focus-ring"
            >
              {category}
            </a>
          </m.li>
        ))}
      </m.ul>
    </section>
  );
}

function Rating({ product }: { product: Product }) {
  return (
    <p className="mt-2 flex items-center gap-1 text-sm">
      <span aria-hidden="true" className={`size-4 bg-rating ${STAR}`} />
      <span className="font-medium tabular-nums">{product.rating.toFixed(1)}</span>
      <span className="text-foreground-subtle tabular-nums">({count.format(product.reviews)})</span>
      <span className="sr-only">out of 5, from {count.format(product.reviews)} reviews</span>
    </p>
  );
}

function Price({ product }: { product: Product }) {
  const off =
    product.mrp === undefined ? 0 : Math.round(((product.mrp - product.price) * 100) / product.mrp);
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="font-sans text-lg font-bold tabular-nums">
        {formatMoney(paise(product.price))}
      </span>
      {product.mrp !== undefined && (
        <>
          <span className="text-sm text-foreground-subtle tabular-nums line-through">
            <span className="sr-only">MRP </span>
            {formatMoney(paise(product.mrp))}
          </span>
          <span className="text-sm font-semibold text-price-discount">{off}% off</span>
        </>
      )}
    </p>
  );
}

function ProductCard({
  product,
  preset,
  onAdd,
}: {
  product: Product;
  preset: MotionPreset;
  onAdd: (product: Product) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [photo, bottle] = TONE_CLASSES[product.tone];
  return (
    <m.li
      variants={rise(preset)}
      className="group relative flex flex-col rounded-xl bg-surface p-3 shadow-sm transition-shadow duration-base ease-standard hover:shadow-lg"
    >
      <div
        aria-hidden="true"
        className={`${photo} flex aspect-square items-end justify-center overflow-hidden rounded-lg pb-[12%]`}
      >
        <span
          className={`${bottle} h-1/2 w-1/4 rounded-t-full rounded-b-lg transition-transform duration-slow ease-standard group-hover:-translate-y-1.5 group-hover:scale-105`}
        />
      </div>
      <button
        type="button"
        aria-pressed={saved}
        aria-label={`Save ${product.name}`}
        className="absolute top-4 right-4 inline-flex h-11 items-center rounded-full border border-border-strong bg-surface px-3 text-xs font-semibold transition-colors duration-fast hover:bg-surface-muted focus-visible:focus-ring aria-pressed:border-brand aria-pressed:bg-brand-subtle aria-pressed:text-brand-subtle-foreground"
        onClick={() => {
          setSaved((value) => !value);
        }}
      >
        <m.span
          key={String(saved)}
          initial={{ scale: saved ? 1.3 : 1 }}
          animate={{ scale: 1 }}
          transition={preset.pop}
        >
          Save
        </m.span>
      </button>
      {/* In the text, not on the photo: on a phone the card is too narrow for it beside Save. */}
      {product.badge !== undefined && (
        <span
          className={`${BADGE_CLASSES[product.badge]} mt-3 self-start rounded-full px-2.5 py-0.5 text-xs font-semibold`}
        >
          {product.badge}
        </span>
      )}
      <p
        className={`${product.badge === undefined ? 'mt-3' : 'mt-1.5'} text-xs font-medium text-foreground-subtle`}
      >
        Unibelle
      </p>
      <h3 className="mt-0.5 text-sm font-semibold">{product.name}</h3>
      <p className="text-xs text-foreground-subtle">{product.detail}</p>
      <Rating product={product} />
      <Price product={product} />
      <div className="mt-auto pt-3">
        <button
          type="button"
          className="h-11 w-full rounded-md bg-brand text-sm font-semibold text-brand-foreground transition-colors duration-fast hover:bg-brand-hover focus-visible:focus-ring"
          onClick={() => {
            onAdd(product);
          }}
        >
          Add to cart
        </button>
      </div>
    </m.li>
  );
}

function Products({ preset, onAdd }: { preset: MotionPreset; onAdd: (product: Product) => void }) {
  return (
    <section
      id="products"
      aria-labelledby="products-title"
      className="mx-auto max-w-page px-gutter py-section"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="products-title" className="font-display text-3xl font-semibold">
          Bestsellers this week
        </h2>
        <a
          href="#products"
          className="rounded-xs text-sm font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:focus-ring"
        >
          View all
        </a>
      </div>
      <m.ul
        initial={preset.reveal ? 'hidden' : false}
        whileInView="shown"
        viewport={{ once: true, amount: 0.1 }}
        variants={oneByOne(preset)}
        className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
      >
        {PRODUCTS.map((product) => (
          <ProductCard key={product.id} product={product} preset={preset} onAdd={onAdd} />
        ))}
      </m.ul>
    </section>
  );
}

function Offers() {
  return (
    <section
      id="offers"
      aria-labelledby="offers-title"
      className="mx-auto max-w-page px-gutter py-section pt-0"
    >
      <h2 id="offers-title" className="sr-only">
        Offers
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl bg-secondary-subtle p-8 text-secondary-subtle-foreground">
          <p className="text-sm font-semibold">Skin care routines</p>
          <h3 className="mt-2 font-display text-3xl font-semibold">Three steps to calm skin</h3>
          <a
            href="#products"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-secondary px-5 text-sm font-semibold text-secondary-foreground transition-colors duration-fast hover:bg-secondary-hover focus-visible:focus-ring"
          >
            Build my routine
          </a>
        </article>
        <article className="rounded-2xl bg-accent-subtle p-8 text-accent-subtle-foreground">
          <p className="text-sm font-semibold">Gifting</p>
          <h3 className="mt-2 font-display text-3xl font-semibold">
            Gift sets under {formatMoney(paise(99_900))}
          </h3>
          <a
            href="#products"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-foreground transition-colors duration-fast hover:bg-accent-hover focus-visible:focus-ring"
          >
            Shop gifts
          </a>
        </article>
      </div>
    </section>
  );
}

const FOOTER_LINKS = {
  Shop: ['New arrivals', 'Bestsellers', 'Gift sets'],
  Help: ['Track an order', 'Returns', 'Contact us'],
  Company: ['About us', 'Careers', 'Credits'],
} as const;

function SiteFooter() {
  return (
    <footer className="bg-surface-inverse text-foreground-inverse">
      <div className="mx-auto grid max-w-page gap-8 px-gutter py-12 md:grid-cols-4">
        <div>
          <p className="font-display text-2xl font-semibold">Beautinique</p>
          <p className="mt-2 text-sm">Beauty you can trust, delivered across Pune.</p>
        </div>
        {Object.entries(FOOTER_LINKS).map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <p className="text-sm font-semibold">{title}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {links.map((link) => (
                <li key={link}>
                  <a
                    href="#top"
                    className="rounded-xs text-sm text-brand-text-inverse underline-offset-4 hover:underline focus-visible:focus-ring-inverse"
                  >
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}

function Showcase() {
  const { reducedMotion } = usePlaygroundSettings();
  const preset = motionPreset('customer', reducedMotion);
  const [cartCount, setCartCount] = useState(2);
  const [announcement, setAnnouncement] = useState('');
  const add = (product: Product) => {
    setCartCount((value) => value + 1);
    setAnnouncement(`${product.name} added to your cart.`);
  };

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
        <div id="top" className="bg-background">
          <PromoStrip />
          <SiteHeader cartCount={cartCount} preset={preset} />
          <Hero preset={preset} />
          <Categories preset={preset} />
          <Products preset={preset} onAdd={add} />
          <Offers />
          <SiteFooter />
          <p role="status" className="sr-only">
            {announcement}
          </p>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <PlaygroundShell title={TITLE} links={PAGES} layout="full">
        <Showcase />
      </PlaygroundShell>
    </StrictMode>,
  );
}
