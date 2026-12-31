// Bundled read-only venue catalog for offline/static testing.
// Used only when the API cannot be reached; normal runs always use Flask/MySQL data.
// Photos point at /offline/*.jpg assets copied into the Vite build.

export const OFFLINE_EVENT_TYPES = [
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Wedding and relationship anniversaries",
    "id": 6,
    "name": "Anniversary"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Baby shower and welcome celebrations",
    "id": 7,
    "name": "Baby Shower"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Birthday celebrations for all ages",
    "id": 5,
    "name": "Birthday Party"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Business conferences and seminars",
    "id": 10,
    "name": "Conference"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Conferences, launches, and team events",
    "id": 4,
    "name": "Corporate Event"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Cultural performances and community gatherings",
    "id": 9,
    "name": "Cultural Event"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Engagement and introduction ceremonies",
    "id": 3,
    "name": "Engagement"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Graduation and achievement celebrations",
    "id": 8,
    "name": "Graduation Party"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Post-wedding receptions and dinners",
    "id": 2,
    "name": "Reception"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "description": "Wedding ceremonies and receptions",
    "id": 1,
    "name": "Wedding"
  }
];

export const OFFLINE_FACILITIES = [
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🛏️",
    "id": 17,
    "name": "Accommodation"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "❄️",
    "id": 1,
    "name": "Air Conditioning"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "⚡",
    "id": 10,
    "name": "Backup Generator"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🥂",
    "id": 13,
    "name": "Bar Area"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "👰",
    "id": 7,
    "name": "Bridal Suite"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🍽️",
    "id": 3,
    "name": "Catering"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "💃",
    "id": 14,
    "name": "Dance Floor"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🎀",
    "id": 16,
    "name": "Decoration"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🌿",
    "id": 9,
    "name": "Garden / Lawn"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🅿️",
    "id": 2,
    "name": "Parking"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🚻",
    "id": 18,
    "name": "Restrooms"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🛡️",
    "id": 11,
    "name": "Security"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🔊",
    "id": 5,
    "name": "Sound System"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🎭",
    "id": 6,
    "name": "Stage"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🏊",
    "id": 8,
    "name": "Swimming Pool"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "🚗",
    "id": 15,
    "name": "Valet Parking"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "♿",
    "id": 12,
    "name": "Wheelchair Access"
  },
  {
    "created_at": "Mon, 23 Nov 2026 21:00:59 GMT",
    "icon": "📶",
    "id": 4,
    "name": "Wi-Fi"
  }
];

export const OFFLINE_VENUES = [
  {
    "address": "1 Amahoro Way, Remera",
    "average_rating": 0.0,
    "base_price": 3200000.0,
    "booking_count": 1,
    "capacity_max": 1500,
    "capacity_min": 300,
    "city": "Kigali",
    "description": "One of Kigali's largest purpose-built event venues, with a pillarless plenary hall, exhibition space, and full production capabilities. Designed for major conferences and celebrations.",
    "facilities": [
      "Accommodation",
      "Air Conditioning",
      "Backup Generator",
      "Catering",
      "Decoration",
      "Parking",
      "Restrooms",
      "Security",
      "Sound System",
      "Stage",
      "Valet Parking",
      "Wheelchair Access",
      "Wi-Fi"
    ],
    "facility_ids": [
      1,
      2,
      3,
      4,
      5,
      6,
      10,
      11,
      12,
      15,
      16,
      17,
      18
    ],
    "facility_names": "Accommodation,Air Conditioning,Backup Generator,Catering,Decoration,Parking,Restrooms,Security,Sound System,Stage,Valet Parking,Wheelchair Access,Wi-Fi",
    "id": 7,
    "image_count": 3,
    "is_active": 1,
    "name": "Amahoro Convention Centre",
    "pincode": "250104",
    "pricing_type": "fixed",
    "primary_image_url": "/offline/heritage-hall.jpg",
    "review_count": 0,
    "state": "Kigali City",
    "status": "approved",
    "venue_type": "indoor",
    "event_type_ids": [
      10,
      4,
      9,
      1
    ],
    "images": [
      {
        "id": 19,
        "image_url": "/offline/heritage-hall.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 20,
        "image_url": "/offline/modern-conference.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 21,
        "image_url": "/offline/ballroom-detail.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "3 Innovation Park, Kicukiro",
    "average_rating": 4.0,
    "base_price": 1100000.0,
    "booking_count": 2,
    "capacity_max": 500,
    "capacity_min": 80,
    "city": "Kigali",
    "description": "A polished conference and event centre with divisible halls, high-speed connectivity, and dedicated breakout rooms. Built for productive summits, launches, and gala dinners.",
    "facilities": [
      "Accommodation",
      "Air Conditioning",
      "Backup Generator",
      "Catering",
      "Decoration",
      "Parking",
      "Restrooms",
      "Security",
      "Sound System",
      "Stage",
      "Wheelchair Access",
      "Wi-Fi"
    ],
    "facility_ids": [
      1,
      2,
      3,
      4,
      5,
      6,
      10,
      11,
      12,
      16,
      17,
      18
    ],
    "facility_names": "Accommodation,Air Conditioning,Backup Generator,Catering,Decoration,Parking,Restrooms,Security,Sound System,Stage,Wheelchair Access,Wi-Fi",
    "id": 5,
    "image_count": 3,
    "is_active": 1,
    "name": "Heritage Conference Centre",
    "pincode": "250103",
    "pricing_type": "fixed",
    "primary_image_url": "/offline/modern-conference.jpg",
    "review_count": 1,
    "state": "Kigali City",
    "status": "approved",
    "venue_type": "indoor",
    "event_type_ids": [
      10,
      4,
      8,
      1
    ],
    "images": [
      {
        "id": 13,
        "image_url": "/offline/modern-conference.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 14,
        "image_url": "/offline/heritage-hall.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 15,
        "image_url": "/offline/poolside-reception.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "19 Bay View Drive, Kibuye",
    "average_rating": 0.0,
    "base_price": 950000.0,
    "booking_count": 1,
    "capacity_max": 350,
    "capacity_min": 120,
    "city": "Karongi",
    "description": "A light-filled pavilion set directly on the water with wraparound glass walls and a generous sunset deck. An unforgettable setting for ceremonies and seated dinners.",
    "facilities": [
      "Backup Generator",
      "Bar Area",
      "Catering",
      "Decoration",
      "Garden / Lawn",
      "Parking",
      "Restrooms",
      "Security",
      "Sound System",
      "Stage"
    ],
    "facility_ids": [
      2,
      3,
      5,
      6,
      9,
      10,
      11,
      13,
      16,
      18
    ],
    "facility_names": "Backup Generator,Bar Area,Catering,Decoration,Garden / Lawn,Parking,Restrooms,Security,Sound System,Stage",
    "id": 6,
    "image_count": 3,
    "is_active": 1,
    "name": "Lakeside Pavilion",
    "pincode": "250202",
    "pricing_type": "semi_fixed",
    "primary_image_url": "/offline/lakeside-pavilion.jpg",
    "review_count": 0,
    "state": "Western Province",
    "status": "approved",
    "venue_type": "both",
    "event_type_ids": [
      6,
      3,
      2,
      1
    ],
    "images": [
      {
        "id": 16,
        "image_url": "/offline/lakeside-pavilion.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 17,
        "image_url": "/offline/garden-lawn.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 18,
        "image_url": "/offline/outdoor-ceremony.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "7 Lakeside Road, Gisenyi",
    "average_rating": 5.0,
    "base_price": 1250000.0,
    "booking_count": 3,
    "capacity_max": 450,
    "capacity_min": 100,
    "city": "Rubavu",
    "description": "An expansive lakeside garden with manicured lawns, a covered marquee, and sunset views over Lake Kivu. A romantic setting for outdoor ceremonies and relaxed receptions.",
    "facilities": [
      "Accommodation",
      "Backup Generator",
      "Bar Area",
      "Catering",
      "Dance Floor",
      "Decoration",
      "Garden / Lawn",
      "Parking",
      "Restrooms",
      "Security",
      "Stage"
    ],
    "facility_ids": [
      2,
      3,
      6,
      9,
      10,
      11,
      13,
      14,
      16,
      17,
      18
    ],
    "facility_names": "Accommodation,Backup Generator,Bar Area,Catering,Dance Floor,Decoration,Garden / Lawn,Parking,Restrooms,Security,Stage",
    "id": 2,
    "image_count": 3,
    "is_active": 1,
    "name": "Lakeview Garden Estate",
    "pincode": "250201",
    "pricing_type": "semi_fixed",
    "primary_image_url": "/offline/garden-lawn.jpg",
    "review_count": 1,
    "state": "Western Province",
    "status": "approved",
    "venue_type": "outdoor",
    "event_type_ids": [
      6,
      3,
      2,
      1
    ],
    "images": [
      {
        "id": 4,
        "image_url": "/offline/garden-lawn.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 5,
        "image_url": "/offline/outdoor-ceremony.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 6,
        "image_url": "/offline/garden-tent.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "45 Heritage Square, Ngoma",
    "average_rating": 5.0,
    "base_price": 2400000.0,
    "booking_count": 3,
    "capacity_max": 800,
    "capacity_min": 200,
    "city": "Huye",
    "description": "A stately indoor-outdoor venue wrapped around a private courtyard. Rich wood finishes, a sweeping staircase, and flexible reception spaces create a timeless backdrop for grand celebrations.",
    "facilities": [
      "Accommodation",
      "Air Conditioning",
      "Bridal Suite",
      "Catering",
      "Decoration",
      "Garden / Lawn",
      "Parking",
      "Restrooms",
      "Security",
      "Sound System",
      "Stage",
      "Valet Parking",
      "Wi-Fi"
    ],
    "facility_ids": [
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      9,
      11,
      15,
      16,
      17,
      18
    ],
    "facility_names": "Accommodation,Air Conditioning,Bridal Suite,Catering,Decoration,Garden / Lawn,Parking,Restrooms,Security,Sound System,Stage,Valet Parking,Wi-Fi",
    "id": 3,
    "image_count": 3,
    "is_active": 1,
    "name": "Royal Courtyard Hall",
    "pincode": "250301",
    "pricing_type": "fixed",
    "primary_image_url": "/offline/royal-courtyard.jpg",
    "review_count": 1,
    "state": "Southern Province",
    "status": "approved",
    "venue_type": "both",
    "event_type_ids": [
      10,
      9,
      2,
      1
    ],
    "images": [
      {
        "id": 7,
        "image_url": "/offline/royal-courtyard.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 8,
        "image_url": "/offline/heritage-hall.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 9,
        "image_url": "/offline/ballroom-detail.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "12 Convention Avenue, Nyarugenge",
    "average_rating": 4.5,
    "base_price": 1800000.0,
    "booking_count": 4,
    "capacity_max": 600,
    "capacity_min": 150,
    "city": "Kigali",
    "description": "A luminous, column-free ballroom in the heart of Kigali with crystal chandeliers, a grand pre-function lounge, and an experienced events team. Ideal for elegant weddings and high-profile receptions.",
    "facilities": [
      "Accommodation",
      "Air Conditioning",
      "Backup Generator",
      "Bridal Suite",
      "Catering",
      "Dance Floor",
      "Decoration",
      "Parking",
      "Restrooms",
      "Security",
      "Sound System",
      "Stage",
      "Wi-Fi"
    ],
    "facility_ids": [
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      10,
      11,
      14,
      16,
      17,
      18
    ],
    "facility_names": "Accommodation,Air Conditioning,Backup Generator,Bridal Suite,Catering,Dance Floor,Decoration,Parking,Restrooms,Security,Sound System,Stage,Wi-Fi",
    "id": 1,
    "image_count": 3,
    "is_active": 1,
    "name": "The Grand Ballroom",
    "pincode": "250101",
    "pricing_type": "fixed",
    "primary_image_url": "/offline/grand-ballroom.jpg",
    "review_count": 2,
    "state": "Kigali City",
    "status": "approved",
    "venue_type": "indoor",
    "event_type_ids": [
      6,
      4,
      2,
      1
    ],
    "images": [
      {
        "id": 1,
        "image_url": "/offline/grand-ballroom.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 2,
        "image_url": "/offline/ballroom-detail.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 3,
        "image_url": "/offline/reception-detail.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "88 Skyline Tower, Kacyiru",
    "average_rating": 4.0,
    "base_price": 850000.0,
    "booking_count": 3,
    "capacity_max": 220,
    "capacity_min": 60,
    "city": "Kigali",
    "description": "A stylish rooftop venue with panoramic city views, an open-air terrace, and a sleek indoor lounge. Perfect for intimate weddings, cocktail receptions, and brand launches.",
    "facilities": [
      "Air Conditioning",
      "Bar Area",
      "Decoration",
      "Restrooms",
      "Security",
      "Sound System",
      "Wheelchair Access",
      "Wi-Fi"
    ],
    "facility_ids": [
      1,
      4,
      5,
      11,
      12,
      13,
      16,
      18
    ],
    "facility_names": "Air Conditioning,Bar Area,Decoration,Restrooms,Security,Sound System,Wheelchair Access,Wi-Fi",
    "id": 4,
    "image_count": 3,
    "is_active": 1,
    "name": "The Rooftop Terrace",
    "pincode": "250102",
    "pricing_type": "negotiable",
    "primary_image_url": "/offline/rooftop-terrace.jpg",
    "review_count": 1,
    "state": "Kigali City",
    "status": "approved",
    "venue_type": "outdoor",
    "event_type_ids": [
      5,
      4,
      3,
      2
    ],
    "images": [
      {
        "id": 10,
        "image_url": "/offline/rooftop-terrace.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 11,
        "image_url": "/offline/reception-detail.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 12,
        "image_url": "/offline/poolside-reception.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  },
  {
    "address": "22 Volcano View Lane, Kinigi",
    "average_rating": 0.0,
    "base_price": 600000.0,
    "booking_count": 1,
    "capacity_max": 180,
    "capacity_min": 50,
    "city": "Musanze",
    "description": "A hidden garden retreat surrounded by mature trees, flowering hedges, and a charming glasshouse. Intimate, photogenic, and wonderfully private for small celebrations.",
    "facilities": [
      "Backup Generator",
      "Catering",
      "Decoration",
      "Garden / Lawn",
      "Parking",
      "Restrooms",
      "Security",
      "Stage"
    ],
    "facility_ids": [
      2,
      3,
      6,
      9,
      10,
      11,
      16,
      18
    ],
    "facility_names": "Backup Generator,Catering,Decoration,Garden / Lawn,Parking,Restrooms,Security,Stage",
    "id": 8,
    "image_count": 3,
    "is_active": 1,
    "name": "The Secret Garden",
    "pincode": "250401",
    "pricing_type": "negotiable",
    "primary_image_url": "/offline/garden-tent.jpg",
    "review_count": 0,
    "state": "Northern Province",
    "status": "approved",
    "venue_type": "outdoor",
    "event_type_ids": [
      7,
      5,
      3,
      1
    ],
    "images": [
      {
        "id": 22,
        "image_url": "/offline/garden-tent.jpg",
        "caption": "",
        "is_primary": true,
        "moderation_status": "approved"
      },
      {
        "id": 23,
        "image_url": "/offline/garden-lawn.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      },
      {
        "id": 24,
        "image_url": "/offline/outdoor-ceremony.jpg",
        "caption": "",
        "is_primary": false,
        "moderation_status": "approved"
      }
    ]
  }
];

/** True for a network-level/offline failure, not a normal API response error. */
export const isOfflineApiError = (error) => {
  if (!error) return false;
  // No response = browser/network failure or backend unreachable.
  if (!error.response) return true;
  // Vite/dev proxy returns 500/502/503/504 when the backend target is down.
  const status = error.response.status;
  return status === 500 || status === 502 || status === 503 || status === 504;
};

export const getOfflineVenue = (venueId) =>
  OFFLINE_VENUES.find((venue) => String(venue.id) === String(venueId)) || null;

/**
 * Client-side equivalent of the public /venues/search filters, used only while
 * offline so the bundled catalog still behaves like the real catalog.
 */
export const filterOfflineVenues = (venues, filters, priceRange = null) => {
  const selectedPrice = priceRange || null;
  return venues.filter((venue) => {
    if (filters.city && String(venue.city || '').toLowerCase() !== String(filters.city).toLowerCase()) return false;
    if (filters.eventTypeId && !(venue.event_type_ids || []).map(String).includes(String(filters.eventTypeId))) return false;
    const guests = Number(filters.guestCount || 0);
    if (guests > 0 && (
      Number(venue.capacity_min || 0) > guests || Number(venue.capacity_max || 0) < guests
    )) return false;
    if (filters.pricingTypes?.length && !filters.pricingTypes.includes(venue.pricing_type)) return false;
    if (filters.venueTypes?.length && !filters.venueTypes.includes(venue.venue_type)) return false;
    if (filters.facilityIds?.length) {
      const ids = (venue.facility_ids || []).map(String);
      if (!filters.facilityIds.every((id) => ids.includes(String(id)))) return false;
    }
    const price = Number(venue.base_price) || 0;
    if (filters.capacityMin > 0 && Number(venue.capacity_max || 0) < filters.capacityMin) return false;
    if (filters.capacityMax > 0 && Number(venue.capacity_min || 0) > filters.capacityMax) return false;
    if (filters.maxBudget > 0 && price > filters.maxBudget) return false;
    if (selectedPrice) {
      if (selectedPrice.min !== null && price < selectedPrice.min) return false;
      if (selectedPrice.max !== null && price >= selectedPrice.max) return false;
    }
    return true;
  }).sort((a, b) => {
    if (filters.sort === 'rating') return Number(b.average_rating || 0) - Number(a.average_rating || 0);
    if (filters.sort === 'price_low') return Number(a.base_price || 0) - Number(b.base_price || 0);
    if (filters.sort === 'price_high') return Number(b.base_price || 0) - Number(a.base_price || 0);
    if (filters.sort === 'newest') return Number(b.id || 0) - Number(a.id || 0);
    return (Number(b.booking_count || 0) - Number(a.booking_count || 0))
      || (Number(b.average_rating || 0) - Number(a.average_rating || 0))
      || Number(a.id || 0) - Number(b.id || 0);
  });
};
