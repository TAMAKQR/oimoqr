import { useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const IconBonuses = ({ className = 'w-6 h-6' }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" />
        <path d="M2 7h20v5H2z" />
        <path d="M12 22V7" />
        <path d="M12 7h5a2 2 0 0 0 0-4c-3 0-5 4-5 4" />
        <path d="M12 7H7a2 2 0 0 1 0-4c3 0 5 4 5 4" />
    </svg>
);
const IconOrders = ({ className = 'w-6 h-6' }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 8l-9 5-9-5" />
        <path d="M3 8l9-5 9 5v8l-9 5-9-5V8z" />
    </svg>
);
const IconHeart = ({ className = 'w-6 h-6' }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
    </svg>
);
const IconUser = ({ className = 'w-6 h-6' }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21a8 8 0 0 0-16 0" />
        <circle cx="12" cy="7" r="4" />
    </svg>
);

const menuItems = [
    {
        id: 'bonuses',
        labelKey: 'navBonuses',
        Icon: IconBonuses,
        path: '/customer/bonuses'
    },
    {
        id: 'orders',
        labelKey: 'navOrders',
        Icon: IconOrders,
        path: '/customer/orders'
    },
    {
        id: 'favorites',
        labelKey: 'navFavorites',
        Icon: IconHeart,
        path: '/customer/favorites'
    },
    {
        id: 'profile',
        labelKey: 'navProfile',
        Icon: IconUser,
        path: '/customer/profile'
    }
];

export default function CustomerBottomNav() {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation();
    const navRef = useRef(null);

    // Пробрасываем фактическую высоту нижнего меню в CSS переменную
    useEffect(() => {
        const update = () => {
            const height = navRef.current?.getBoundingClientRect?.().height || 0;
            document.documentElement.style.setProperty('--customer-bottom-nav-height', `${height}px`);
        };

        update();
        window.addEventListener('resize', update);
        return () => {
            window.removeEventListener('resize', update);
            document.documentElement.style.setProperty('--customer-bottom-nav-height', '0px');
        };
    }, []);

    return (
        <div
            ref={navRef}
            className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), var(--visual-bottom-offset, 0px))' }}
        >
            <div className="max-w-[480px] mx-auto">
                <div className="grid grid-cols-4 gap-1">
                    {menuItems.map((item) => {
                        const isActive = location.pathname === item.path ||
                            (item.id === 'bonuses' && location.pathname.startsWith('/customer/bonuses'));
                        const Icon = item.Icon;

                        return (
                            <button
                                key={item.id}
                                onClick={() => navigate(item.path)}
                                className={`flex flex-col items-center justify-center py-2 px-1 transition-colors ${isActive
                                    ? 'text-green-600'
                                    : 'text-gray-500 active:text-gray-700'
                                    }`}
                            >
                                <span className="mb-0.5"><Icon className="w-6 h-6" /></span>
                                <span className="text-xs font-medium">{t(`customerMenu.${item.labelKey}`)}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
