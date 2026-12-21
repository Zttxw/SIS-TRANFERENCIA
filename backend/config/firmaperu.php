<?php

declare(strict_types=1);

return [
    'client_id' => env('FIRMAPERU_CLIENT_ID'),
    'client_secret' => env('FIRMAPERU_CLIENT_SECRET'),
    'token_url' => env('FIRMAPERU_TOKEN_URL'),
    'public_url' => env('FIRMAPERU_PUBLIC_URL', env('APP_URL')),
    'session_minutes' => (int) env('FIRMAPERU_SESSION_MINUTES', 15),
    'max_upload_kb' => (int) env('FIRMAPERU_MAX_UPLOAD_KB', 20480),
    'ca_bundle' => env('FIRMAPERU_CA_BUNDLE'),
    'openssl_binary' => env('FIRMAPERU_OPENSSL_BINARY', 'openssl'),
    'stamp_image_path' => env('FIRMAPERU_STAMP_IMAGE', resource_path('images/firma-sello.png')),
    'ette_stamp_image_path' => env('FIRMAPERU_ETTE_STAMP_IMAGE', resource_path('images/imagenFirma3rh.jpg')),
];
