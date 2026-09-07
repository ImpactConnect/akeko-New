// ===== NAVBAR SCROLL EFFECT =====
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', window.scrollY > 50);
});

// ===== HAMBURGER MOBILE MENU =====
const hamburger = document.getElementById('hamburger');
const navLinks = document.getElementById('navLinks');

hamburger.addEventListener('click', () => {
    navLinks.classList.toggle('open');
    hamburger.classList.toggle('active');
});

// Close nav when a link is clicked
navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
        navLinks.classList.remove('open');
        hamburger.classList.remove('active');
    });
});

// ===== INTERSECTION OBSERVER — SCROLL ANIMATIONS =====
const animObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            animObserver.unobserve(entry.target);
        }
    });
}, { threshold: 0.1, rootMargin: '0px 0px -60px 0px' });

document.querySelectorAll('.animate-in, .animate-in-right').forEach(el => {
    animObserver.observe(el);
});

// ===== STAGGERED CARD ANIMATIONS =====
const cardObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            const cards = entry.target.querySelectorAll(
                '.feature-card, .testimonial-card, .partner-card'
            );
            cards.forEach((card, i) => {
                setTimeout(() => {
                    card.style.opacity = '1';
                    card.style.transform = 'translateY(0)';
                }, i * 80);
            });
            cardObserver.unobserve(entry.target);
        }
    });
}, { threshold: 0.05 });

document.querySelectorAll('.feature-grid, .partner-grid').forEach(grid => {
    grid.querySelectorAll('.feature-card, .partner-card').forEach(card => {
        card.style.opacity = '0';
        card.style.transform = 'translateY(24px)';
        card.style.transition = 'opacity 0.55s ease-out, transform 0.55s ease-out';
    });
    cardObserver.observe(grid);
});

// ===== TESTIMONIAL CAROUSEL =====
(function initCarousel() {
    const track = document.getElementById('testimonialTrack');
    const dotsContainer = document.getElementById('tDots');
    const prevBtn = document.getElementById('tPrev');
    const nextBtn = document.getElementById('tNext');

    if (!track) return;

    const cards = Array.from(track.children);
    const totalCards = cards.length;
    let currentIndex = 0;

    // Determine how many cards are visible based on viewport
    function getVisible() {
        if (window.innerWidth <= 768) return 1;
        if (window.innerWidth <= 1024) return 2;
        return 3;
    }

    function getMaxIndex() {
        return Math.max(0, totalCards - getVisible());
    }

    // Build dots
    function buildDots() {
        dotsContainer.innerHTML = '';
        const max = getMaxIndex();
        for (let i = 0; i <= max; i++) {
            const dot = document.createElement('button');
            dot.className = 't-dot' + (i === currentIndex ? ' active' : '');
            dot.setAttribute('aria-label', `Go to slide ${i + 1}`);
            dot.addEventListener('click', () => goTo(i));
            dotsContainer.appendChild(dot);
        }
    }

    function updateDots() {
        dotsContainer.querySelectorAll('.t-dot').forEach((dot, i) => {
            dot.classList.toggle('active', i === currentIndex);
        });
    }

    function getCardWidth() {
        if (cards.length === 0) return 0;
        const style = getComputedStyle(track);
        const gap = parseFloat(style.gap) || 28;
        const visible = getVisible();
        // Width of one card slot = (track width - gaps) / visible
        const trackWidth = track.parentElement.clientWidth;
        return (trackWidth - gap * (visible - 1)) / visible;
    }

    function goTo(index) {
        const max = getMaxIndex();
        currentIndex = Math.max(0, Math.min(index, max));
        const cardWidth = getCardWidth();
        const gap = 28;
        const offset = currentIndex * (cardWidth + gap);
        track.style.transform = `translateX(-${offset}px)`;
        updateDots();
    }

    prevBtn.addEventListener('click', () => goTo(currentIndex - 1));
    nextBtn.addEventListener('click', () => goTo(currentIndex + 1));

    // Touch / swipe support
    let touchStartX = 0;
    track.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
    track.addEventListener('touchend', (e) => {
        const delta = touchStartX - e.changedTouches[0].clientX;
        if (Math.abs(delta) > 40) {
            delta > 0 ? goTo(currentIndex + 1) : goTo(currentIndex - 1);
        }
    });

    // Init and handle resize
    function init() {
        currentIndex = Math.min(currentIndex, getMaxIndex());
        buildDots();
        goTo(currentIndex);
    }

    init();

    let resizeTimer;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(init, 150);
    });

    // Auto-advance every 6s
    let autoPlay = setInterval(() => {
        goTo(currentIndex >= getMaxIndex() ? 0 : currentIndex + 1);
    }, 6000);

    // Pause autoplay on hover
    track.parentElement.addEventListener('mouseenter', () => clearInterval(autoPlay));
    track.parentElement.addEventListener('mouseleave', () => {
        autoPlay = setInterval(() => {
            goTo(currentIndex >= getMaxIndex() ? 0 : currentIndex + 1);
        }, 6000);
    });
})();
