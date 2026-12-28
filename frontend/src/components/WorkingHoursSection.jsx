import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const dayLabelKeys = {
  monday: 'dayMonday',
  tuesday: 'dayTuesday',
  wednesday: 'dayWednesday',
  thursday: 'dayThursday',
  friday: 'dayFriday',
  saturday: 'daySaturday',
  sunday: 'daySunday',
};

const normalizeSchedule = (schedule) => {
  if (!schedule || typeof schedule !== 'object') return null;
  return schedule;
};

const getScheduleStatus = (schedule, t) => {
  if (!schedule) {
    return { isOpen: true, message: '', currentDay: null, todaySchedule: null };
  }

  const now = new Date();
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const currentDay = dayNames[now.getDay()];
  const previousDay = dayNames[(now.getDay() + 6) % 7];
  const currentTime = now.getHours() * 60 + now.getMinutes();
  const todaySchedule = schedule[currentDay];
  const prevSchedule = schedule[previousDay];

  const toMinutes = (value) => {
    if (!value || !String(value).includes(':')) return null;
    const [hours, minutes] = String(value).split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
    return hours * 60 + minutes;
  };

  const prevOpen = toMinutes(prevSchedule?.open);
  const prevClose = toMinutes(prevSchedule?.close);
  if (prevSchedule?.isOpen && !prevSchedule?.is247 && prevOpen !== null && prevClose !== null && prevClose < prevOpen && currentTime < prevClose) {
    return {
      isOpen: true,
      message: t('customerMenu.openUntil', { time: prevSchedule.close }),
      currentDay,
      todaySchedule,
    };
  }

  if (!todaySchedule || !todaySchedule.isOpen) {
    return {
      isOpen: false,
      message: t('customerMenu.closedToday'),
      currentDay,
      todaySchedule,
    };
  }

  if (todaySchedule.is247) {
    return {
      isOpen: true,
      message: t('customerMenu.aroundClock'),
      currentDay,
      todaySchedule,
    };
  }

  const openTime = toMinutes(todaySchedule.open);
  const closeTime = toMinutes(todaySchedule.close);

  if (openTime === null || closeTime === null) {
    return { isOpen: true, message: '', currentDay, todaySchedule };
  }

  const isOpenNow = closeTime > openTime
    ? currentTime >= openTime && currentTime < closeTime
    : currentTime >= openTime || currentTime < closeTime;

  if (isOpenNow) {
    return {
      isOpen: true,
      message: t('customerMenu.openUntil', { time: todaySchedule.close }),
      currentDay,
      todaySchedule,
    };
  }

  if (closeTime > openTime && currentTime < openTime) {
    return {
      isOpen: false,
      message: t('customerMenu.opensAt', { time: todaySchedule.open }),
      currentDay,
      todaySchedule,
    };
  }

  return {
    isOpen: false,
    message: t('customerMenu.closed'),
    currentDay,
    todaySchedule,
  };
};

const WorkingHoursSection = ({ restaurant }) => {
  const { t } = useTranslation();
  const [currentStatus, setCurrentStatus] = useState({ isOpen: false, message: '' });
  const [deliveryStatus, setDeliveryStatus] = useState({ isOpen: false, message: '' });
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    checkStatus();
    // Update status every minute
    const interval = setInterval(checkStatus, 60000);
    return () => clearInterval(interval);
  }, [restaurant, t]);

  const checkStatus = () => {
    if (!restaurant) return;

    const normalizedWorkingHours = normalizeSchedule(restaurant.workingHours);
    const normalizedDeliveryHours = normalizeSchedule(restaurant.deliveryHours || restaurant.workingHours);

    if (restaurant.isTemporarilyClosed) {
      setCurrentStatus({
        isOpen: false,
        message: restaurant.closureReason || t('customerMenu.temporarilyClosed')
      });
      setDeliveryStatus(getScheduleStatus(normalizedDeliveryHours, t));
      return;
    }

    setCurrentStatus(getScheduleStatus(normalizedWorkingHours, t));
    setDeliveryStatus(getScheduleStatus(normalizedDeliveryHours, t));
  };

  if (!restaurant || (!restaurant.workingHours && !restaurant.isTemporarilyClosed)) {
    return null;
  }

  // Get current day info
  const now = new Date();
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const currentDay = dayNames[now.getDay()];
  const todaySchedule = restaurant.workingHours?.[currentDay];

  return (
    <>
      {/* Compact Hours Display */}
      <button
        onClick={() => setShowDetails(!showDetails)}
        className={`text-xs sm:text-sm font-medium cursor-pointer transition-colors ${currentStatus.isOpen ? 'text-green-600 hover:text-green-700' : 'text-red-600 hover:text-red-700'
          }`}
      >
        🕐 {todaySchedule?.is247
          ? t('customerMenu.aroundClock')
          : (todaySchedule && todaySchedule.isOpen ? `${todaySchedule.open}–${todaySchedule.close}` : t('customerMenu.dayOff'))
        }
      </button>

      {/* Details Modal */}
      {showDetails && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowDetails(false)}
        >
          <div
            className="bg-white rounded-lg p-6 max-w-sm w-full shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-lg font-bold">{t('customerMenu.hoursTitle')}</h3>
              <button
                onClick={() => setShowDetails(false)}
                className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
              >
                ×
              </button>
            </div>

            {restaurant.isTemporarilyClosed ? (
              <div className="text-center py-4">
                <p className="text-red-600 font-semibold mb-2">● {t('customerMenu.temporarilyClosed')}</p>
                {restaurant.closureReason && (
                  <p className="text-gray-600 text-sm">{restaurant.closureReason}</p>
                )}
              </div>
            ) : todaySchedule && todaySchedule.isOpen ? (
              <div>
                <div className="mb-4 p-3 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-600 mb-1">{t('customerMenu.today')}, <span className="capitalize font-medium">{t(`customerMenu.${dayLabelKeys[currentDay]}`)}</span></p>
                  <p className="text-lg font-bold">
                    {todaySchedule.is247
                      ? t('customerMenu.aroundClock')
                      : `${todaySchedule.open} – ${todaySchedule.close}`}
                  </p>
                  <p className={`text-sm font-medium mt-2 ${currentStatus.isOpen ? 'text-green-600' : 'text-red-600'}`}>
                    {currentStatus.isOpen ? `● ${t('customerMenu.open')}` : `● ${t('customerMenu.closed')}`}
                    {currentStatus.message && <span className="font-normal"> • {currentStatus.message}</span>}
                  </p>
                </div>

                {restaurant.deliveryEnabled && (
                  <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-100">
                    <p className="text-sm text-gray-600 mb-1">{t('customerMenu.delivery')}</p>
                    <p className={`text-sm font-medium ${deliveryStatus.isOpen ? 'text-green-600' : 'text-red-600'}`}>
                      {deliveryStatus.isOpen
                        ? `● ${t('customerMenu.acceptsOrders')}`
                        : `● ${t('customerMenu.notAcceptingOrders')}`}
                      {deliveryStatus.message && <span className="font-normal"> • {deliveryStatus.message}</span>}
                    </p>
                  </div>
                )}

                {/* All week schedule */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-gray-500 uppercase mb-2">{t('customerMenu.weeklySchedule')}</p>
                  {Object.entries(dayLabelKeys).map(([day, labelKey]) => {
                    const schedule = restaurant.workingHours?.[day];
                    const isCurrent = day === currentDay;
                    return (
                      <div
                        key={day}
                        className={`flex justify-between text-sm py-1 ${isCurrent ? 'font-semibold' : ''}`}
                      >
                        <span className={`capitalize ${isCurrent ? 'text-primary-600' : 'text-gray-700'}`}>
                          {t(`customerMenu.${labelKey}`)}
                        </span>
                        <span className={schedule?.isOpen ? 'text-gray-900' : 'text-red-600'}>
                          {schedule?.isOpen
                            ? (schedule.is247 ? t('customerMenu.aroundClock') : `${schedule.open} – ${schedule.close}`)
                            : t('customerMenu.dayOff')
                          }
                        </span>
                      </div>
                    );
                  })}
                </div>

                {restaurant.deliveryEnabled && restaurant.deliveryHours && (
                  <div className="space-y-2 mt-5">
                    <p className="text-xs font-semibold text-gray-500 uppercase mb-2">{t('customerMenu.deliverySchedule')}</p>
                    {Object.entries(dayLabelKeys).map(([day, labelKey]) => {
                      const schedule = restaurant.deliveryHours?.[day];
                      const isCurrent = day === currentDay;
                      return (
                        <div
                          key={`delivery-${day}`}
                          className={`flex justify-between text-sm py-1 ${isCurrent ? 'font-semibold' : ''}`}
                        >
                          <span className={`capitalize ${isCurrent ? 'text-primary-600' : 'text-gray-700'}`}>
                            {t(`customerMenu.${labelKey}`)}
                          </span>
                          <span className={schedule?.isOpen ? 'text-gray-900' : 'text-red-600'}>
                            {schedule?.isOpen
                              ? (schedule.is247 ? t('customerMenu.aroundClock') : `${schedule.open} – ${schedule.close}`)
                              : t('customerMenu.dayOff')
                            }
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-4">
                <p className="text-red-600 font-semibold">● {t('customerMenu.closedToday')}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default WorkingHoursSection;