import { renderHome } from './views/home.js';
import { renderPrivacy } from './views/privacy.js';

const app = document.getElementById('app');
const navbar = document.getElementById('navbar');
const progressBar = document.getElementById('scroll-progress');
const backToTop = document.getElementById('back-to-top');
const menuToggle = document.getElementById('menu-toggle');
const mobileDrawer = document.getElementById('mobile-drawer');
const navItems = document.querySelectorAll('.nav-item, .drawer-link');

let currentRoute = null;
let revealObserver = null;

function closeDrawer() {
    mobileDrawer.classList.remove('open');
    menuToggle.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
}

function setActiveNav(key) {
    navItems.forEach((link) => {
        const matchesSection = link.getAttribute('data-section') === key;
        const matchesRoute = link.getAttribute('data-route') === key;
        link.classList.toggle('active', matchesSection || matchesRoute);
    });
}

function initReveal() {
    if (revealObserver) revealObserver.disconnect();
    const revealEls = app.querySelectorAll('.reveal');
    revealEls.forEach((el, idx) => {
        el.style.transitionDelay = `${(idx % 3) * 70}ms`;
    });

    if ('IntersectionObserver' in window) {
        revealObserver = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('visible');
                        revealObserver.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
        );
        revealEls.forEach((el) => revealObserver.observe(el));
    } else {
        revealEls.forEach((el) => el.classList.add('visible'));
    }
}

function initPointerEffects() {
    const supportsHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!supportsHover || reducedMotion) return;

    app.querySelectorAll('.card').forEach((card) => {
        card.addEventListener('mousemove', (e) => {
            const rect = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
            card.style.setProperty('--my', `${e.clientY - rect.top}px`);
        });
    });

    const heroImg = document.getElementById('hero-img');
    const phoneFrame = document.getElementById('phone-frame');
    if (heroImg && phoneFrame) {
        heroImg.addEventListener('mousemove', (e) => {
            const rect = heroImg.getBoundingClientRect();
            const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -10;
            const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 12;
            phoneFrame.style.animation = 'none';
            phoneFrame.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateY(-6px)`;
        });
        heroImg.addEventListener('mouseleave', () => {
            phoneFrame.style.transform = '';
            phoneFrame.style.animation = '';
        });
    }
}

function renderRoute(route, scrollToId = null) {
    if (currentRoute !== route) {
        currentRoute = route;
        app.innerHTML = route === 'privacy' ? renderPrivacy() : renderHome();
        document.title =
            route === 'privacy'
                ? 'Privacy Policy — vibe'
                : 'vibe — Pure Music Without Compromise';

        if (route === 'home') {
            initReveal();
            initPointerEffects();
        }
    }

    if (route === 'privacy') {
        setActiveNav('privacy');
        window.scrollTo({ top: 0, behavior: 'auto' });
        updateScrollUI();
    } else if (scrollToId) {
        const target = document.getElementById(scrollToId);
        if (target) {
            setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 20);
        }
    } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
        updateScrollUI();
    }
}

function handleHash() {
    const hash = window.location.hash || '#/';
    if (hash === '#/privacy') {
        renderRoute('privacy');
    } else if (hash === '#features' || hash === '#about') {
        renderRoute('home', hash.slice(1));
    } else {
        renderRoute('home');
    }
}

document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-route], a[data-section]');
    if (!link) return;

    const route = link.getAttribute('data-route');
    const section = link.getAttribute('data-section');
    closeDrawer();

    if (route) {
        e.preventDefault();
        const targetHash = route === 'privacy' ? '#/privacy' : '#/';
        if (window.location.hash !== targetHash) {
            window.location.hash = targetHash;
        } else {
            renderRoute(route);
        }
    } else if (section) {
        e.preventDefault();
        const targetHash = `#${section}`;
        if (currentRoute !== 'home') {
            window.location.hash = targetHash;
        } else {
            history.replaceState(null, '', targetHash);
            const target = document.getElementById(section);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
});

menuToggle.addEventListener('click', () => {
    const isOpen = mobileDrawer.classList.toggle('open');
    menuToggle.classList.toggle('open', isOpen);
    menuToggle.setAttribute('aria-expanded', String(isOpen));
});

backToTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

let ticking = false;
function updateScrollUI() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const pct = maxScroll > 0 ? Math.min(100, (scrollTop / maxScroll) * 100) : 0;
    progressBar.style.width = `${pct}%`;

    navbar.classList.toggle('scrolled', scrollTop > 16);
    backToTop.classList.toggle('show', scrollTop > 420);

    if (currentRoute === 'home') {
        const sections = ['top', 'features', 'about']
            .map((id) => document.getElementById(id))
            .filter(Boolean);
        let activeId = 'top';
        const probe = scrollTop + window.innerHeight * 0.32;
        for (const sec of sections) {
            if (probe >= sec.offsetTop) activeId = sec.id;
        }
        setActiveNav(activeId);
    }
}

window.addEventListener(
    'scroll',
    () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
            updateScrollUI();
            ticking = false;
        });
    },
    { passive: true }
);

window.addEventListener('hashchange', handleHash);
handleHash();