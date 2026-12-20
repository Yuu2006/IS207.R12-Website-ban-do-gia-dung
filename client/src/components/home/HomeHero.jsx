import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import kitchenImage from '../../assets/login-kitchen.jpg';
import './HomeHero.css';

export const HOME_HERO_SLIDES = [
  {
    id: 'festive',
    src: '/home/festive-hero.jpg',
    alt: 'Không gian gia đình ấm cúng với ánh đèn trang trí mùa lễ hội và thiết bị gia dụng hiện đại',
    position: 'center 55%',
    eyebrow: 'Mùa lễ hội',
    title: 'Khuyến mãi cuối năm – giảm đến 50%',
    description: 'Sắm tủ lạnh, máy giặt, máy lạnh và thiết bị nhà bếp chính hãng với ưu đãi lớn nhất năm để đón Tết trọn vẹn.',
    action: 'Săn deal ngay', href: '/sale',
  },
  {
    id: 'shopping',
    src: '/homecare-hero.jpg',
    alt: 'Căn bếp hiện đại với tủ lạnh, lò nướng và lò vi sóng',
    position: 'center 65%', mirrored: true,
    eyebrow: 'Mua sắm cho tổ ấm',
    title: 'Thiết bị gia dụng chính hãng',
    description: 'Khám phá thiết bị gia dụng cho mọi không gian, chọn sản phẩm phù hợp với nhu cầu của bạn.',
    action: 'Mua ngay', href: '/products',
  },
  {
    id: 'rental',
    src: kitchenImage,
    alt: 'Không gian bếp sáng với đảo bếp và tủ gia dụng âm tường',
    position: 'center 58%',
    eyebrow: 'Linh hoạt theo nhu cầu',
    title: 'Cần dùng, có ngay đồ thuê',
    description: 'Khám phá thiết bị đang cho thuê, xem giá và chọn thời gian sử dụng phù hợp với kế hoạch của bạn.',
    action: 'Thuê ngay', href: '/rentals',
  },
  {
    id: 'comparison',
    src: '/homecare-compare-hero.jpg',
    alt: 'Ảnh chụp máy giặt và máy sấy cửa trước đặt cạnh nhau trong phòng giặt',
    position: 'center 65%',
    eyebrow: 'Hiểu rõ trước khi chọn',
    title: 'Đặt cạnh nhau, chọn dễ hơn',
    description: 'So sánh 2–4 sản phẩm cùng loại về giá, thông số, bảo hành và chi phí sở hữu trước khi quyết định.',
    action: 'So sánh ngay', href: '/compare',
  },
];
const SLIDES = HOME_HERO_SLIDES;
const SLIDE_INTERVAL = 5500;
const TRANSITION_DURATION = 850;

// Slide copy and destination change together; pause autoplay during interaction or reduced motion.
export default function HomeHero() {
  const [slide, setSlide] = useState({ active: 0, previous: null, direction: 'next' });
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hidden, setHidden] = useState(false);
  const transitionLocked = useRef(false);
  const transitioning = slide.previous !== null;
  const currentSlide = SLIDES[slide.active];
  const autoPlaying = !hovered && !focused && !paused && !reducedMotion && !hidden;

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(preference.matches);
    const syncVisibility = () => setHidden(document.hidden);
    syncMotion(); syncVisibility();
    preference.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      preference.removeEventListener('change', syncMotion);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  // Warm the next local image before its slide starts, avoiding an empty incoming frame.
  useEffect(() => {
    const image = new Image();
    image.decoding = 'async';
    image.src = SLIDES[(slide.active + 1) % SLIDES.length].src;
  }, [slide.active]);

  // Ignore repeated input until both image layers finish, then release the outgoing layer.
  function selectSlide(index, direction = 'next') {
    if (transitionLocked.current || index === slide.active) return;
    transitionLocked.current = true;
    setSlide({ active: index, previous: slide.active, direction });
  }

  useEffect(() => {
    if (!transitioning) return undefined;
    const timer = window.setTimeout(() => {
      transitionLocked.current = false;
      setSlide(current => ({ ...current, previous: null }));
    }, reducedMotion ? 0 : TRANSITION_DURATION);
    return () => window.clearTimeout(timer);
  }, [transitioning, reducedMotion]);

  useEffect(() => {
    if (!autoPlaying || transitioning) return undefined;
    const timer = window.setTimeout(() => selectSlide((slide.active + 1) % SLIDES.length), SLIDE_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, transitioning, slide.active]);

  function move(direction) {
    selectSlide((slide.active + (direction === 'next' ? 1 : SLIDES.length - 1)) % SLIDES.length, direction);
  }

  function imageLayer(index, outgoing = false) {
    const image = SLIDES[index];
    return <div key={`${index}-${outgoing ? 'out' : 'active'}`} className={`home-hero__layer${transitioning ? outgoing ? ' is-leaving' : ' is-entering' : ''}`} aria-hidden={outgoing || undefined}>
      <img src={image.src} alt={outgoing ? '' : image.alt} style={{ objectPosition: image.position, '--hero-mirror': image.mirrored ? -1 : 1 }} fetchPriority={index === 0 ? 'high' : 'auto'} decoding="async" />
    </div>;
  }

  return <section
    className="home-hero"
    aria-label="Ảnh giới thiệu HomeCare"
    aria-roledescription="trình chiếu"
    data-direction={slide.direction}
    style={{ '--hero-transition-duration': `${TRANSITION_DURATION}ms` }}
    onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? 'previous' : 'next');
      }
    }}
  >
    <div className="home-hero__images" aria-live="off">
      {slide.previous !== null && imageLayer(slide.previous, true)}
      {imageLayer(slide.active)}
    </div>
    <div className="home-hero__shade" aria-hidden="true" />
    <div className="home-hero__copy" key={currentSlide.id}>
      <span className="text-title-md">{currentSlide.eyebrow}</span>
      <h1 className="font-display text-display-lg-mobile text-balance lg:text-display-lg">{currentSlide.title}</h1>
      <p className="text-body-lg">{currentSlide.description}</p>
    </div>
    <button className="home-hero__arrow home-hero__arrow--previous" type="button" onClick={() => move('previous')} disabled={transitioning} aria-label="Ảnh giới thiệu trước"><ChevronLeft size={16} aria-hidden="true" /></button>
    <button className="home-hero__arrow home-hero__arrow--next" type="button" onClick={() => move('next')} disabled={transitioning} aria-label="Ảnh giới thiệu tiếp theo"><ChevronRight size={16} aria-hidden="true" /></button>
    <div className="home-hero__footer">
      <div className="home-hero__dots" role="group" aria-label="Chọn mục giới thiệu">
        {SLIDES.map((item, index) => <button key={item.id} type="button" className="home-hero__dot" aria-label={`Xem mục ${item.action}`} aria-current={slide.active === index ? 'true' : undefined} disabled={transitioning} onClick={() => selectSlide(index)}><span aria-hidden="true" /></button>)}
      </div>
      <Link to={currentSlide.href} className="home-hero__cta">{currentSlide.action}</Link>
    </div>
    {!reducedMotion && <button className="home-hero__autoplay" type="button" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? 'Bật tự chuyển ảnh' : 'Tạm dừng tự chuyển ảnh'}</button>}
    <span className="oc-sr-only" role="status" aria-live={autoPlaying ? 'off' : 'polite'}>Ảnh {slide.active + 1} trên {SLIDES.length}</span>
  </section>;
}
