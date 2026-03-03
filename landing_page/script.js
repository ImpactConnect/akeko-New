// Intersection Observer for fade-in animations
const observerOptions = {
    root: null,
    rootMargin: '0px',
    threshold: 0.1
};

const observer = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('fade-in-up');
            observer.unobserve(entry.target);
        }
    });
}, observerOptions);

document.addEventListener('DOMContentLoaded', () => {
    // Select elements to animate
    const animatedElements = document.querySelectorAll('.feature-card, .section-header, .cta-content, .hero-content');

    animatedElements.forEach(el => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(20px)';
        el.style.transition = 'opacity 0.6s ease-out, transform 0.6s ease-out';
        observer.observe(el);
    });

    // Add class for animation style
    const style = document.createElement('style');
    style.innerHTML = `
        .fade-in-up {
            opacity: 1 !important;
            transform: translateY(0) !important;
        }
    `;
    document.head.appendChild(style);

    // Form Handling
    const handleFormSubmit = async (e, type) => {
        e.preventDefault();
        const input = e.target.querySelector('input[type="email"]');
        const button = e.target.querySelector('button');
        const email = input.value;
        const originalText = button.innerText;

        if (!email) return;

        button.innerText = 'Opening WhatsApp...';
        button.disabled = true;

        try {
            // WhatsApp redirection logic
            const phoneNumber = '2347032196863';
            let message = '';

            if (type === 'beta') {
                message = `Hello, I'm interested in joining the Akeko+ Beta program! 🚀\n\nMy email is: ${email}`;
            } else {
                message = `Hello, please add me to the Akeko+ Waitlist! 🔔\n\nMy email is: ${email}`;
            }

            const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;

            // Open WhatsApp in a new tab
            window.open(whatsappUrl, '_blank');

            button.innerText = 'Sent to WhatsApp! 💬';
            input.value = '';
            setTimeout(() => {
                button.innerText = originalText;
                button.disabled = false;
            }, 3000);

        } catch (error) {
            console.error('Redirection error:', error);
            button.innerText = 'Error';
            setTimeout(() => {
                button.innerText = originalText;
                button.disabled = false;
            }, 3000);
        }
    };

    const betaForm = document.querySelector('.beta-form-card .email-form');
    if (betaForm) {
        betaForm.addEventListener('submit', (e) => handleFormSubmit(e, 'beta'));
    }

    const waitlistForm = document.querySelector('.waitlist-card .email-form');
    if (waitlistForm) {
        waitlistForm.addEventListener('submit', (e) => handleFormSubmit(e, 'waitlist'));
    }
});
