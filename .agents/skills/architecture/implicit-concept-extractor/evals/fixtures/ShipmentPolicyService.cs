public static class ShipmentPolicyService
{
    public static bool CanCreateShipment(
        string destinationCountry,
        string destinationRegion,
        string postalCode,
        string taxCategory,
        string deliverySpeed,
        bool specialHandlingFlags,
        bool fragile,
        bool refrigerated)
    {
        if (destinationCountry == "US" && deliverySpeed == "EXPRESS" && fragile)
        {
            return postalCode.StartsWith("9") == false;
        }

        if (destinationCountry == "US" && deliverySpeed == "STANDARD" && refrigerated)
        {
            return destinationRegion != "AK" && destinationRegion != "HI";
        }

        if (destinationCountry == "CA" && taxCategory == "FOOD" && refrigerated)
        {
            return destinationRegion != "NU";
        }

        if (specialHandlingFlags && deliverySpeed == "EXPRESS")
        {
            return false;
        }

        return true;
    }
}
