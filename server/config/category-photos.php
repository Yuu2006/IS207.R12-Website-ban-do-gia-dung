<?php
declare(strict_types=1);

// Curated photographs shipped with the client; upload overrides are stored separately in MySQL.
function categoryPhotoDefaults(): array
{
    $photos = [
        'tu-lanh' => ['/categories/tu-lanh.jpg', 'right center'],
        'may-giat' => ['/categories/may-giat.jpg', 'center 60%'],
        'may-lanh' => ['/categories/may-lanh.jpg', 'center 57%'],
        'tivi' => ['/categories/tivi.jpg', 'center 52%'],
        'bep-tu' => ['/categories/bep-tu.jpg', 'center 84%'],
        'noi-com-dien' => ['/categories/noi-com-dien.jpg', 'center 40%'],
        'robot-hut-bui' => ['/categories/robot-hut-bui.jpg', 'center center'],
        'may-loc-nuoc' => ['/categories/may-loc-nuoc.jpg', 'center center'],
        'gia-dung-nha-bep' => ['/categories/tu-lanh.jpg', 'center 53%'],
        'thiet-bi-lam-sach' => ['/categories/may-giat.jpg', 'center 60%'],
        'thiet-bi-loc-nuoc' => ['/categories/may-loc-nuoc.jpg', 'center center'],
        'nhom-dien-lanh-dien-may' => ['/categories/tivi.jpg', 'center 52%'],
        'nhom-dien-gia-dung' => ['/categories/tu-lanh.jpg', 'center 53%'],
        'nhom-may-loc-nuoc' => ['/categories/may-loc-nuoc.jpg', 'center center'],
        'nhom-do-gia-dung' => ['/categories/tu-lanh.jpg', 'center 53%'],
        'nhom-lam-dep-cham-soc-ca-nhan' => ['/category-banners/personal-care.jpg', 'center center'],
    ];
    foreach (categoryProductPhotos() as $slug => $photo) {
        $photos[$slug] = [$photo['local_path'], 'center center'];
    }
    return $photos;
}

// Original source and author for every photograph distributed with the storefront.
function categoryPhotoCredit(string $url): array
{
    $credits = [
        '/categories/tu-lanh.jpg' => ['https://www.pexels.com/photo/silver-french-door-refrigerator-in-the-kitchen-4933255/', 'Curtis Adams / Pexels'],
        '/categories/may-giat.jpg' => ['https://www.pexels.com/photo/white-washing-machine-with-beige-towels-19846385/', 'Lisa Anna / Pexels'],
        '/categories/may-lanh.jpg' => ['https://www.pexels.com/photo/air-conditioner-in-a-house-16592625/', 'Airam Dato-on / Pexels'],
        '/categories/tivi.jpg' => ['https://www.pexels.com/photo/flat-screen-tv-1571458/', 'Viaceslav Kat / Pexels'],
        '/categories/bep-tu.jpg' => ['https://www.pexels.com/photo/induction-stove-on-white-countertop-4992469/', 'Rachel Claire / Pexels'],
        '/categories/noi-com-dien.jpg' => ['https://www.pexels.com/photo/cozy-rustic-kitchen-with-rice-cooker-and-flowers-31479830/', 'Pew Nguyen / Pexels'],
        '/categories/robot-hut-bui.jpg' => ['https://www.pexels.com/photo/white-round-robot-vacuum-on-gray-tiled-floor-7641488/', 'MART PRODUCTION / Pexels'],
        '/categories/may-loc-nuoc.jpg' => ['https://unsplash.com/photos/a-white-rectangular-device-_UCE9QHsYEM', 'Michael Holzinger / Bluewater Sweden / Unsplash'],
        '/category-banners/personal-care.jpg' => ['https://www.pexels.com/photo/a-woman-at-a-hairdresser-14615063/', 'Daniil Kondrashin / Pexels'],
    ];
    if (isset($credits[$url])) return $credits[$url];
    foreach (categoryProductPhotos() as $photo) {
        if ($photo['local_path'] === $url) return [$photo['source_url'], $photo['credit']];
    }
    return ['', ''];
}

// Real, category-specific product photographs, with their original source recorded for the demo.
function categoryProductPhotos(): array
{
    static $photos = null;
    return $photos ??= json_decode(file_get_contents(__DIR__ . '/category-product-photos.json'), true, 512, JSON_THROW_ON_ERROR);
}
