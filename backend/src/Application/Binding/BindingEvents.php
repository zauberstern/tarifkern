<?php

declare(strict_types=1);

namespace App\Application\Binding;

final class BindingEvents
{
    public const string STATUS = 'binding_status';
    public const string SUBMIT = 'SubmitToCarrier';
    public const string CANCEL = 'CancelAtCarrier';

    public static function walletTopic(string $policyholderId): string
    {
        return 'https://tarifkern.invalid/wallets/'.$policyholderId;
    }
}
